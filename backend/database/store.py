from datetime import datetime, timedelta, timezone
from pathlib import Path
import math

from sqlalchemy import (JSON, Boolean, DateTime, Float, Index, Integer, String, create_engine,
                        delete, event, func, select)
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


class Base(DeclarativeBase):
    pass


class Prediction(Base):
    __tablename__ = "predictions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    amount: Mapped[float] = mapped_column(Float)
    probability: Mapped[float] = mapped_column(Float)
    anomaly_score: Mapped[float] = mapped_column(Float)
    risk: Mapped[str] = mapped_column(String(24), index=True)
    model_version: Mapped[str] = mapped_column(String(48), index=True)
    latency_ms: Mapped[float] = mapped_column(Float)
    predicted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    source: Mapped[str] = mapped_column(String(16))
    reference: Mapped[int | None] = mapped_column(Integer)
    label: Mapped[int | None] = mapped_column(Integer)
    thresholds: Mapped[dict] = mapped_column(JSON)
    bins: Mapped[dict] = mapped_column(JSON)
    session_id: Mapped[str | None] = mapped_column(String(40), index=True)


class ReplaySession(Base):
    __tablename__ = "replay_sessions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    cursor: Mapped[int] = mapped_column(Integer)
    speed: Mapped[float] = mapped_column(Float)
    running: Mapped[bool] = mapped_column(Boolean)


Index("ix_predictions_version_time", Prediction.model_version, Prediction.predicted_at)


def now():
    return datetime.now(timezone.utc)


def iso(value):
    return value.replace(tzinfo=value.tzinfo or timezone.utc).isoformat()


def as_prediction(row):
    return {
        "id": row.id, "transaction_id": row.id, "amount": row.amount,
        "probability": row.probability, "anomaly_score": row.anomaly_score,
        "risk": row.risk, "model_version": row.model_version, "latency_ms": row.latency_ms,
        "predicted_at": iso(row.predicted_at), "source": row.source, "reference": row.reference,
        "label": row.label, "thresholds": row.thresholds, "status": "Scored",
        "explanation": {"type": "decision thresholds", "endpoint": "/api/explain",
                        "summary": f"The calibrated probability placed this transaction in {row.risk.lower()}."},
    }


class Store:
    def __init__(self, url):
        target = make_url(url)
        self.sqlite = target.get_backend_name() == "sqlite"
        if self.sqlite and target.database not in (None, ":memory:"):
            Path(target.database).parent.mkdir(parents=True, exist_ok=True)
        self.engine = create_engine(url, pool_pre_ping=True)
        if self.sqlite:
            @event.listens_for(self.engine, "connect")
            def pragmas(connection, _):
                connection.execute("PRAGMA journal_mode=WAL")
                connection.execute("PRAGMA busy_timeout=5000")
        self.session = sessionmaker(self.engine, expire_on_commit=False)

    def migrate(self):
        from alembic import command
        from alembic.config import Config

        config = Config()
        config.set_main_option("script_location", "backend/database/migrations")
        with self.engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "head")

    def insert(self, predictions):
        with self.session.begin() as db:
            records = [Prediction(**row) for row in predictions]
            db.add_all(records)
        return [as_prediction(row) for row in records]

    def get(self, row_id):
        with self.session() as db:
            record = db.get(Prediction, row_id)
            return as_prediction(record) if record else None

    def history(self, limit=20, offset=0, risk=None, query=None, source=None):
        filters = []
        if risk == "Flagged":
            filters.append(Prediction.risk != "Low risk")
        elif risk:
            filters.append(Prediction.risk == risk)
        if query:
            filters.append(Prediction.id.icontains(query, autoescape=True))
        if source:
            filters.append(Prediction.source == source)
        with self.session() as db:
            total = db.scalar(select(func.count(Prediction.id)).where(*filters))
            rows = db.scalars(select(Prediction).where(*filters)
                              .order_by(Prediction.predicted_at.desc(), Prediction.id.desc())
                              .offset(offset).limit(limit))
            return {"total": total, "items": [as_prediction(row) for row in rows]}

    def metrics(self, version, replay_times=()):
        query = select(Prediction.latency_ms, Prediction.risk, Prediction.label, Prediction.predicted_at, Prediction.reference)
        with self.session() as db:
            rows = db.execute(query.where(Prediction.model_version == version)).all()
        risks = {"Low risk": 0, "Requires review": 0, "High risk": 0}
        latencies, detected, labeled_fraud = [], 0, 0
        activity, historical = {}, {}
        for latency, risk, label, timestamp, reference in rows:
            risks[risk] += 1
            latencies.append(latency)
            detected += int(label == 1 and risk != "Low risk")
            labeled_fraud += int(label == 1)
            bucket = iso(timestamp.replace(second=0, microsecond=0))
            point = activity.setdefault(bucket, {"time": bucket, "scored": 0, "flagged": 0})
            point["scored"] += 1
            point["flagged"] += int(risk != "Low risk")
            if reference is not None and 0 <= reference < len(replay_times):
                slot = int(replay_times[reference] // 120)
                replay = historical.setdefault(slot, {"time": f"{slot // 30:02d}:{(slot % 30) * 2:02d}", "scored": 0, "flagged": 0})
                replay["scored"] += 1
                replay["flagged"] += int(risk != "Low risk")
        latencies.sort()
        total = len(rows)
        flagged = total - risks["Low risk"]
        return {"processed": total, "flagged": flagged, "risk": risks,
                "detected_fraud": detected, "labeled_fraud": labeled_fraud,
                "fraud_detection_rate": detected / labeled_fraud if labeled_fraud else None,
                "alert_frequency": flagged / total if total else None,
                "average_latency_ms": sum(latencies) / total if total else None,
                "p95_latency_ms": latencies[math.ceil(total * .95) - 1] if total else None,
                "activity": sorted(activity.values(), key=lambda point: point["time"])[-90:],
                "replay_activity": [historical[key] for key in sorted(historical)]}

    def drift_rows(self, version):
        with self.session() as db:
            query = (select(Prediction.bins, Prediction.probability)
                     .where(Prediction.model_version == version)
                     .order_by(Prediction.predicted_at.desc()).limit(2000))
            return db.execute(query).all()

    def update_session(self, replay):
        with self.session.begin() as db:
            db.merge(ReplaySession(id=replay.id, updated_at=now(), cursor=replay.cursor,
                                   speed=replay.speed, running=replay.running))

    def prune(self, days, maximum):
        cutoff = now() - timedelta(days=days)
        with self.session.begin() as db:
            db.execute(delete(Prediction).where(Prediction.predicted_at < cutoff))
            excess = db.scalars(select(Prediction.id).order_by(Prediction.predicted_at.desc(), Prediction.id.desc())
                                .offset(maximum).limit(1000)).all()
            if excess:
                db.execute(delete(Prediction).where(Prediction.id.in_(excess)))
            db.execute(delete(ReplaySession).where(ReplaySession.updated_at < cutoff))
