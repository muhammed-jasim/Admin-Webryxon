"""Test settings: in-memory SQLite, locmem email, fast password hashing."""
from .base import *  # noqa: F401, F403

DEBUG = False
APP_ENV = "test"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
# Backup-code / password hashing in tests would otherwise dominate runtime.
