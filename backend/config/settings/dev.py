"""Development settings: console email, SQLite unless DATABASE_URL is set.

Unlike the ERP dev settings (Postgres by default), Admin dev falls back to
SQLite when DATABASE_URL is empty so a fresh clone runs with zero setup.
Set DATABASE_URL (e.g. in backend/.env.local) to develop against Neon.
"""
import os
from .base import *  # noqa: F401, F403

DEBUG = True
APP_ENV = os.environ.get("APP_ENV", "local").strip().lower() or "local"

EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

if os.environ.get("DATABASE_URL", "").strip():
    DATABASES = {"default": build_postgres_config(default_user="webryxon")}  # noqa: F405
elif os.environ.get("DB_ENGINE", "").lower() == "postgres":
    DATABASES = {"default": build_postgres_config(default_user="webryxon")}  # noqa: F405
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",  # noqa: F405
        }
    }
