from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Numeric, Text, func
from app.base import Base


class Deal(Base):
    __tablename__ = "deals"

    id = Column(Integer, primary_key=True, index=True)
    buyer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    amount = Column(Numeric(18, 8), nullable=False)
    currency = Column(String(16), nullable=False, default="ETH")
    status = Column(String(32), nullable=False, default="pending_onchain")
    contract_address = Column(String(42), nullable=True)
    contract_deal_id = Column(String(128), nullable=True, index=True)
    tx_hash = Column(String(80), nullable=True)
    deadline = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class DealEvent(Base):
    __tablename__ = "deal_events"

    id = Column(Integer, primary_key=True, index=True)
    deal_id = Column(Integer, ForeignKey("deals.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(64), nullable=False)
    tx_hash = Column(String(80), nullable=True)
    payload = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
