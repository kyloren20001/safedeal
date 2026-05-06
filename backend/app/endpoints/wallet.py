#app/wallet.py
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.endpoints.news import get_current_user, get_db
from app.models.wallet import Wallet

try:
    from eth_account import Account
    from eth_account.messages import encode_defunct
except Exception:  # pragma: no cover
    Account = None
    encode_defunct = None

_challenge_store: dict[int, str] = {}

router = APIRouter(prefix="/wallet", tags=["wallet"])


@router.get("/{user_id}/primary")
async def get_primary_wallet_address(
    user_id: int,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = (
        select(Wallet)
        .where(Wallet.user_id == user_id)
        .order_by(Wallet.verified_at.desc().nullslast(), Wallet.id.desc())
    )
    wallet = (await db.execute(q)).scalars().first()

    if not wallet:
        raise HTTPException(status_code=404, detail="wallet_not_found")

    return {
        "user_id": user_id,
        "address": wallet.address,
        "chain_id": wallet.chain_id,
        "verified_at": wallet.verified_at.isoformat() if wallet.verified_at else None,
    }

class WalletChallengeIn(BaseModel):
    address: str = Field(..., min_length=42, max_length=42)


class WalletVerifyIn(BaseModel):
    address: str = Field(..., min_length=42, max_length=42)
    signature: str = Field(..., min_length=10)
    chain_id: int = 31337

@router.post("/challenge")
async def create_wallet_challenge(payload: WalletChallengeIn, user=Depends(get_current_user)):
    if not payload.address.startswith("0x"):
        raise HTTPException(status_code=400, detail="invalid_wallet_address")
    nonce = secrets.token_hex(12)
    message = f"Link wallet to SafeDeal account: {user.id}:{nonce}"
    _challenge_store[user.id] = message
    return {"challenge": message}


@router.post("/verify")
async def verify_wallet(
    payload: WalletVerifyIn,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    challenge = _challenge_store.get(user.id)
    if not challenge:
        raise HTTPException(status_code=400, detail="challenge_not_found")

    address = payload.address.lower()
    if Account is None or encode_defunct is None:
        raise HTTPException(status_code=500, detail="eth_account_not_installed")

    try:
        recovered = Account.recover_message(
            encode_defunct(text=challenge),
            signature=payload.signature,
        )
    except Exception:
        raise HTTPException(status_code=400, detail="invalid_signature")

    if recovered.lower() != address:
        raise HTTPException(status_code=400, detail="signature_address_mismatch")

    q = select(Wallet).where(Wallet.user_id == user.id, Wallet.address == address)
    existing = (await db.execute(q)).scalars().first()
    if existing:
        existing.chain_id = payload.chain_id
        existing.verified_at = datetime.now(timezone.utc)
        wallet = existing
    else:
        wallet = Wallet(
            user_id=user.id,
            address=address,
            chain_id=payload.chain_id,
            verified_at=datetime.now(timezone.utc),
        )
        db.add(wallet)

    await db.commit()
    await db.refresh(wallet)
    _challenge_store.pop(user.id, None)
    return {"wallet_id": wallet.id, "address": wallet.address, "chain_id": wallet.chain_id}


@router.get("/me")
async def get_my_wallets(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    q = select(Wallet).where(Wallet.user_id == user.id).order_by(Wallet.id.desc())
    wallets = (await db.execute(q)).scalars().all()
    return [
        {
            "id": w.id,
            "address": w.address,
            "chain_id": w.chain_id,
            "verified_at": w.verified_at.isoformat() if w.verified_at else None,
        }
        for w in wallets
    ]
