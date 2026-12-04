"""WebSocket URL routing for Django Channels."""

from django.urls import path

from apps.core.consumers import SystemPingConsumer

websocket_urlpatterns = [
    path("ws/system/ping/", SystemPingConsumer.as_asgi()),
]
