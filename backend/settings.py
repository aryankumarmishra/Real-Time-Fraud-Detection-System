import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database: str = "sqlite:///var/fraudlens.sqlite"
    origins: tuple = ()
    admin_token: str = ""
    retention_days: int = 7
    retention_rows: int = 50_000
    prime_rows: int = 3000

    @classmethod
    def from_env(cls):
        url = os.getenv("DATABASE_URL", cls.database)
        if url.startswith(("postgres://", "postgresql://")):
            url = "postgresql+psycopg://" + url.split("://", 1)[1]
        return cls(database=url,
                   origins=tuple(x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()),
                   admin_token=os.getenv("ADMIN_TOKEN", ""),
                   retention_days=int(os.getenv("RETENTION_DAYS", "7")),
                   retention_rows=int(os.getenv("RETENTION_ROWS", "50000")),
                   prime_rows=max(0, min(3000, int(os.getenv("PRIME_REPLAY_ROWS", "3000")))))
