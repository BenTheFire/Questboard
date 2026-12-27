"""
Base Django settings for Bloodstone Questboard.

Environment-specific overrides live in `dev.py`, `test.py`, and `prod.py`.
"""

from pathlib import Path
from typing import Any

import environ

# backend/ directory and repo root directory
BASE_DIR = Path(__file__).resolve().parent.parent.parent
REPO_ROOT = BASE_DIR.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    DJANGO_ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    FRONTEND_ORIGIN=(str, "http://localhost:5173"),
    CSRF_TRUSTED_ORIGINS=(list, ["http://localhost:5173", "http://127.0.0.1:5173"]),
    DISCORD_CLIENT_ID=(str, ""),
    DISCORD_CLIENT_SECRET=(str, ""),
    USE_S3_STORAGE=(bool, False),
)

# Load .env from repo root if present (env vars already set in OS/CI take precedence)
_env_file = REPO_ROOT / ".env"
if _env_file.exists():
    environ.Env.read_env(_env_file)

# -----------------------------------------------------------------------------
# Core Security & Hosts
# -----------------------------------------------------------------------------
SECRET_KEY = env("DJANGO_SECRET_KEY", default="django-insecure-dev-placeholder-change-me")
DEBUG = env("DJANGO_DEBUG")
ALLOWED_HOSTS: list[str] = env("DJANGO_ALLOWED_HOSTS")

FRONTEND_ORIGIN: str = env("FRONTEND_ORIGIN").rstrip("/")
CSRF_TRUSTED_ORIGINS: list[str] = env("CSRF_TRUSTED_ORIGINS")
CORS_ALLOWED_ORIGINS: list[str] = [FRONTEND_ORIGIN]
CORS_ALLOW_CREDENTIALS = True

# Session & CSRF cookie defaults for same-origin SPA + WebSockets
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False  # SPA reads csrftoken cookie to attach X-CSRFToken header

# -----------------------------------------------------------------------------
# Applications
# -----------------------------------------------------------------------------
DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
]

THIRD_PARTY_APPS = [
    "channels",
    "corsheaders",
    "simple_history",
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.discord",
    "allauth.headless",
]

LOCAL_APPS = [
    "apps.core",
    "apps.accounts",
    "apps.worlds",
    "apps.scheduler",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

# -----------------------------------------------------------------------------
# Middleware
# -----------------------------------------------------------------------------
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "simple_history.middleware.HistoryRequestMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# -----------------------------------------------------------------------------
# Database (PostgreSQL via psycopg v3)
# -----------------------------------------------------------------------------
DATABASES: dict[str, Any] = {
    "default": env.db(
        "DATABASE_URL",
        default="postgres://bloodstone:bloodstone_dev_password@127.0.0.1:5432/bloodstone_questboard",
    )
}
DATABASES["default"]["ATOMIC_REQUESTS"] = False
DATABASES["default"]["CONN_MAX_AGE"] = env.int("DB_CONN_MAX_AGE", default=60)

# -----------------------------------------------------------------------------
# Cache & Channels (Valkey / Redis)
# -----------------------------------------------------------------------------
VALKEY_URL: str = env("VALKEY_URL", default="redis://127.0.0.1:6379/0")
CHANNEL_REDIS_URL: str = env("CHANNEL_REDIS_URL", default="redis://127.0.0.1:6379/1")

CACHES: dict[str, Any] = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": VALKEY_URL,
    }
}

CHANNEL_LAYERS: dict[str, Any] = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {
            "hosts": [CHANNEL_REDIS_URL],
        },
    }
}

# -----------------------------------------------------------------------------
# Authentication & django-allauth (Headless SPA + Discord Ready)
# -----------------------------------------------------------------------------
AUTH_USER_MODEL = "accounts.User"

AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

ACCOUNT_LOGIN_METHODS = {"email", "username"}
ACCOUNT_SIGNUP_FIELDS = ["email*", "username*"]
ACCOUNT_UNIQUE_EMAIL = True
ACCOUNT_EMAIL_VERIFICATION = "optional"
ACCOUNT_LOGOUT_ON_PASSWORD_CHANGE = False

HEADLESS_ONLY = True
HEADLESS_FRONTEND_URLS = {
    "account_confirm_email": f"{FRONTEND_ORIGIN}/account/verify-email/{{key}}",
    "account_reset_password": f"{FRONTEND_ORIGIN}/account/password/reset",
    "account_reset_password_from_key": f"{FRONTEND_ORIGIN}/account/password/reset/key/{{key}}",
    "account_signup": f"{FRONTEND_ORIGIN}/register",
    "socialaccount_login_error": f"{FRONTEND_ORIGIN}/login?error=social",
}

_discord_client_id: str = env("DISCORD_CLIENT_ID")
_discord_client_secret: str = env("DISCORD_CLIENT_SECRET")

_discord_provider_config: dict[str, Any] = {
    "SCOPE": ["identify", "email"],
}
if _discord_client_id and _discord_client_secret:
    _discord_provider_config["APPS"] = [
        {
            "client_id": _discord_client_id,
            "secret": _discord_client_secret,
            "key": "",
        }
    ]

SOCIALACCOUNT_PROVIDERS: dict[str, Any] = {
    "discord": _discord_provider_config,
}

# -----------------------------------------------------------------------------
# Internationalization & Timezone
# -----------------------------------------------------------------------------
LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

# -----------------------------------------------------------------------------
# Static & Media Files
# -----------------------------------------------------------------------------
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MiB per image

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
