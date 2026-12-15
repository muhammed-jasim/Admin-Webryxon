"""Fernet encryption for secrets at rest (TOTP secrets today, product API keys later)."""
import base64
import hashlib
from functools import lru_cache

from cryptography.fernet import Fernet
from django.conf import settings


@lru_cache(maxsize=1)
def _fernet() -> Fernet:
    key = (getattr(settings, "TOKEN_ENCRYPTION_KEY", "") or "").strip()
    if not key:
        # Dev fallback: derive a stable key from SECRET_KEY. Production must
        # set TOKEN_ENCRYPTION_KEY explicitly (see backend/.env.example).
        digest = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
        key = base64.urlsafe_b64encode(digest).decode()
    return Fernet(key.encode())


def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode()).decode()


def decrypt_secret(ciphertext: str) -> str:
    return _fernet().decrypt(ciphertext.encode()).decode()
