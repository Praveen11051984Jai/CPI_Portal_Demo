"""Pre-migration startup hook: widen alembic_version.version_num on PostgreSQL so long revision IDs never truncate."""
from sqlalchemy import text

from app.database import engine


def main() -> None:
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE IF EXISTS alembic_version "
                    "ALTER COLUMN version_num TYPE VARCHAR(128);"
                )
            )


if __name__ == "__main__":
    main()
