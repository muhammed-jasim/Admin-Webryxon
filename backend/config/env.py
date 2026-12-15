"""Load the environment file matching local development or production."""
import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent


def load_env_file(default_settings_module: str) -> None:
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", default_settings_module)
    settings_module = os.environ.get("DJANGO_SETTINGS_MODULE", default_settings_module)

    filename = ".env.production" if settings_module.endswith(".prod") else ".env.local"
    env_path = BASE_DIR / filename
    if not env_path.exists():
        env_path = BASE_DIR / ".env"

    if env_path.exists():
        load_dotenv(env_path)
