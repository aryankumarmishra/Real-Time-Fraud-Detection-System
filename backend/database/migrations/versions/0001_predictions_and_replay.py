"""Initial prediction ledger and replay sessions."""
import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    op.create_table(
        "predictions",
        sa.Column("id", sa.String(40), primary_key=True),
        sa.Column("amount", sa.Float(), nullable=False),
        sa.Column("probability", sa.Float(), nullable=False),
        sa.Column("anomaly_score", sa.Float(), nullable=False),
        sa.Column("risk", sa.String(24), nullable=False),
        sa.Column("model_version", sa.String(48), nullable=False),
        sa.Column("latency_ms", sa.Float(), nullable=False),
        sa.Column("predicted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("reference", sa.Integer()),
        sa.Column("label", sa.Integer()),
        sa.Column("thresholds", sa.JSON(), nullable=False),
        sa.Column("bins", sa.JSON(), nullable=False),
        sa.Column("session_id", sa.String(40)),
    )
    for key in ("risk", "model_version", "predicted_at", "session_id"):
        op.create_index(f"ix_predictions_{key}", "predictions", [key])
    op.create_index("ix_predictions_version_time", "predictions", ["model_version", "predicted_at"])
    op.create_table(
        "replay_sessions",
        sa.Column("id", sa.String(40), primary_key=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cursor", sa.Integer(), nullable=False),
        sa.Column("speed", sa.Float(), nullable=False),
        sa.Column("running", sa.Boolean(), nullable=False),
    )
    op.create_index("ix_replay_sessions_updated_at", "replay_sessions", ["updated_at"])


def downgrade():
    op.drop_table("replay_sessions")
    op.drop_table("predictions")
