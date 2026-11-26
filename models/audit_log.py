import uuid
from typing import Any, Dict
from sqlalchemy import Column, String, Text, DateTime, JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from database import Base

JSON_TYPE = JSON().with_variant(JSONB, "postgresql")


class AdminAuditLog(Base):
    """Immutable audit log of administrative actions across the platform."""

    __tablename__ = "admin_audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admin_id = Column(String(36), nullable=False, index=True)
    admin_email = Column(String(255), nullable=False, index=True)
    action = Column(String(80), nullable=False, index=True, comment="e.g. user.updated, quiz.deleted")
    target_type = Column(String(50), nullable=False, index=True, comment="user | tenant | api_key | quiz | system")
    target_id = Column(String(100), nullable=True, index=True)
    summary = Column(Text, nullable=False)
    details = Column(JSON_TYPE, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "admin_id": self.admin_id,
            "admin_email": self.admin_email,
            "action": self.action,
            "target_type": self.target_type,
            "target_id": self.target_id,
            "summary": self.summary,
            "details": self.details or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }

