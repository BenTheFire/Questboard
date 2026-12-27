"""App configuration for Foundry Worlds & Bridge Relay."""

from django.apps import AppConfig


class WorldsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.worlds"
    verbose_name = "Foundry Worlds"
