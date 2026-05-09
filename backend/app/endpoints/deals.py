#app/deals.py
import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.endpoints.news import get_current_user, get_db
from app.models.deal import Deal, DealEvent
from app.models.user import User


router = APIRouter(prefix="/deals", tags=["deals"])


class DealCreateIn(BaseModel):
    seller_id: int
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=3)
    amount: float = Field(..., gt=0)
    deadline: datetime
    currency: str = "ETH"
    contract_address: str | None = Field(default=None, min_length=42, max_length=42)
    contract_deal_id: str | None = Field(default=None, max_length=128)
    tx_hash: str | None = Field(default=None, max_length=80)
    status: str | None = Field(default=None, max_length=32)


class DealActionIn(BaseModel):
    tx_hash: str | None = None
    contract_deal_id: str | None = None
    contract_address: str | None = None

class DealSyncOnchainIn(BaseModel):
    contract_address: str | None = None
    contract_deal_id: str | None = None
    tx_hash: str | None = None
    status: str | None = None


def _serialize_deal(d: Deal):
    return {
        "id": d.id,
        "buyer_id": d.buyer_id,
        "seller_id": d.seller_id,
        "title": d.title,
        "description": d.description,
        "amount": float(d.amount),
        "currency": d.currency,
        "status": d.status,
        "contract_address": d.contract_address,
        "contract_deal_id": d.contract_deal_id,
        "tx_hash": d.tx_hash,
        "deadline": d.deadline.isoformat() if d.deadline else None,
        "created_at": d.created_at.isoformat() if d.created_at else None,
    }


async def _append_event(db: AsyncSession, deal_id: int, event_type: str, tx_hash: str | None, payload: dict | None):
    db.add(
        DealEvent(
            deal_id=deal_id,
            event_type=event_type,
            tx_hash=tx_hash,
            payload=json.dumps(payload or {}),
        )
    )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_deal(payload: DealCreateIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    if payload.seller_id == user.id:
        raise HTTPException(status_code=400, detail="seller_must_be_another_user")

    seller = (await db.execute(select(User).where(User.id == payload.seller_id))).scalars().first()
    if not seller:
        raise HTTPException(status_code=404, detail="seller_not_found")

    status_value = payload.status or ("created_onchain" if payload.contract_deal_id else "pending_onchain")

    deal = Deal(
        buyer_id=user.id,
        seller_id=payload.seller_id,
        title=payload.title,
        description=payload.description,
        amount=payload.amount,
        currency=payload.currency,
        deadline=payload.deadline,
        status=status_value,
        contract_address=payload.contract_address,
        contract_deal_id=payload.contract_deal_id,
        tx_hash=payload.tx_hash,
    )
    db.add(deal)
    await db.flush()
    await _append_event(
        db,
        deal.id,
        "DealCreatedLocal",
        payload.tx_hash,
        {
            "by": user.id,
            "contract_address": payload.contract_address,
            "contract_deal_id": payload.contract_deal_id,
            "status": status_value,
        },
    )
    await db.commit()
    await db.refresh(deal)
    return _serialize_deal(deal)


@router.get("")
async def list_deals(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    q = select(Deal).where((Deal.buyer_id == user.id) | (Deal.seller_id == user.id)).order_by(Deal.id.desc())
    deals = (await db.execute(q)).scalars().all()
    return [_serialize_deal(d) for d in deals]


@router.get("/{deal_id}")
async def get_deal(deal_id: int, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    deal = (await db.execute(select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="deal_not_found")
    if user.id not in (deal.buyer_id, deal.seller_id):
        raise HTTPException(status_code=403, detail="forbidden")
    return _serialize_deal(deal)


@router.post("/{deal_id}/fund")
async def mark_funded(deal_id: int, payload: DealActionIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    deal = (await db.execute(select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="deal_not_found")
    if user.id != deal.buyer_id:
        raise HTTPException(status_code=403, detail="only_buyer_can_fund")
    deal.status = "funded"
    if payload.tx_hash:
        deal.tx_hash = payload.tx_hash
    if payload.contract_deal_id:
        deal.contract_deal_id = payload.contract_deal_id
    if payload.contract_address:
        deal.contract_address = payload.contract_address
    await _append_event(db, deal.id, "DealFunded", payload.tx_hash, payload.model_dump())
    await db.commit()
    await db.refresh(deal)
    return _serialize_deal(deal)


@router.post("/{deal_id}/release")
async def release_deal(deal_id: int, payload: DealActionIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    deal = (await db.execute(select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="deal_not_found")
    if user.id != deal.buyer_id:
        raise HTTPException(status_code=403, detail="only_buyer_can_release")
    deal.status = "completed"
    if payload.tx_hash:
        deal.tx_hash = payload.tx_hash
    await _append_event(db, deal.id, "DealReleased", payload.tx_hash, payload.model_dump())
    await db.commit()
    await db.refresh(deal)
    return _serialize_deal(deal)


@router.post("/{deal_id}/refund")
async def refund_deal(deal_id: int, payload: DealActionIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    deal = (await db.execute(select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="deal_not_found")
    if user.id != deal.buyer_id:
        raise HTTPException(status_code=403, detail="only_buyer_can_refund")
    deal.status = "refunded"
    if payload.tx_hash:
        deal.tx_hash = payload.tx_hash
    await _append_event(db, deal.id, "DealRefunded", payload.tx_hash, payload.model_dump())
    await db.commit()
    await db.refresh(deal)
    return _serialize_deal(deal)


@router.get("/{deal_id}/events")
async def deal_events(deal_id: int, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    deal = (await db.execute(select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="deal_not_found")
    if user.id not in (deal.buyer_id, deal.seller_id):
        raise HTTPException(status_code=403, detail="forbidden")
    rows = (await db.execute(select(DealEvent).where(DealEvent.deal_id == deal_id).order_by(DealEvent.id.desc()))).scalars().all()
    return [
        {
            "id": r.id,
            "event_type": r.event_type,
            "tx_hash": r.tx_hash,
            "payload": r.payload,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
@router.post("/{deal_id}/sync-onchain")
async def sync_onchain(
    deal_id: int,
    payload: DealSyncOnchainIn,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    deal = (await db.execute(select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="deal_not_found")
    # Allow both buyer and seller to sync (for flexibility)
    if user.id not in (deal.buyer_id, deal.seller_id):
        raise HTTPException(status_code=403, detail="forbidden")

    if payload.contract_address:
        deal.contract_address = payload.contract_address
    if payload.contract_deal_id:
        deal.contract_deal_id = payload.contract_deal_id
    if payload.tx_hash:
        deal.tx_hash = payload.tx_hash
    if payload.status:
        deal.status = payload.status

    await _append_event(db, deal.id, "DealSyncedOnchain", payload.tx_hash, payload.model_dump())
    await db.commit()
    await db.refresh(deal)
    return _serialize_deal(deal)
