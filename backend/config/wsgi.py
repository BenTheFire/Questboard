"""WSGI config for Bloodstone Questboard (ASGI via Uvicorn is the primary runtime)."""

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

application = get_wsgi_application()
