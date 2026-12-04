"""Test settings for Bloodstone Questboard."""

import os

from .base import *  # noqa: F403
from .base import DATABASES as BASE_DATABASES

DEBUG = False

# Fast password hashing for rapid test execution
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

# Use PostgreSQL when TEST_DATABASE_URL or CI is set; fall back cleanly to
# local SQLite only if explicitly requested via USE_SQLITE_FOR_TESTS=1 when
# Docker is unavailable on a developer laptop.
if os.environ.get("USE_SQLITE_FOR_TESTS") == "1":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": ":memory:",
        }
    }
else:
    # Close connections immediately in tests so async worker threads never block
    # PostgreSQL test database teardown.
    DATABASES = {
        **BASE_DATABASES,
        "default": {
            **BASE_DATABASES["default"],
            "CONN_MAX_AGE": 0,
        },
    }

# Use InMemoryChannelLayer & LocMemCache in unit tests unless USE_REDIS_FOR_TESTS=1
if os.environ.get("USE_REDIS_FOR_TESTS") != "1":
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        }
    }
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }
