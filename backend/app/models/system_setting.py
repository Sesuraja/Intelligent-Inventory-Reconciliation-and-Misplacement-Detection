from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, JSON, Text, ForeignKey
from app.core.database import Base

class SystemSetting(Base):
    __tablename__ = "system_settings"

    key = Column(String, primary_key=True)  # e.g. "thresholds.abstain_band", "windows.aggregation", etc.
    category = Column(String, nullable=False, index=True)  # thresholds, abstain_bands, windows, retention, feature_flags
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=True, default=1, index=True)
    value = Column(JSON, nullable=False)
    description = Column(Text, nullable=True)
    last_modified_by = Column(String, default="admin")
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
