"""WebSocket URL routing for Django Channels."""

from django.urls import path

from apps.core.consumers import SystemPingConsumer
from apps.worlds.consumers import FoundryBridgeConsumer, WorldClientConsumer

websocket_urlpatterns = [
    path("ws/system/ping/", SystemPingConsumer.as_asgi()),
    path("ws/foundry/bridge/", FoundryBridgeConsumer.as_asgi()),
    path("ws/worlds/<slug:world_slug>/live/", WorldClientConsumer.as_asgi()),
]
