"""Production settings for Bloodstone Questboard."""

from .base import *  # noqa: F403
from .base import env

DEBUG = False

# Require an explicit, non-placeholder secret key in production
if SECRET_KEY == "django-insecure-dev-placeholder-change-me":  # noqa: F405
    raise RuntimeError("DJANGO_SECRET_KEY must be set to a secure value in production.")

# HTTPS & Proxy Security Headers
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", default=True)
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = env.int("SECURE_HSTS_SECONDS", default=31536000)
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True

# S3 / Cloudflare R2 Object Storage for Media when enabled
if env.bool("USE_S3_STORAGE", default=False):
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "access_key": env("AWS_ACCESS_KEY_ID"),
                "secret_key": env("AWS_SECRET_ACCESS_KEY"),
                "bucket_name": env("AWS_STORAGE_BUCKET_NAME"),
                "endpoint_url": env("AWS_S3_ENDPOINT_URL", default=None),
                "custom_domain": env("AWS_S3_CUSTOM_DOMAIN", default=None),
                "default_acl": None,
                "querystring_auth": False,
            },
        },
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
        },
    }
