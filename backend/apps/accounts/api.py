"""Account API endpoints."""

from __future__ import annotations

from typing import cast

from django.http import HttpRequest
from ninja import Router
from ninja.security import django_auth

from apps.accounts.models import User
from apps.accounts.schemas import UserMeOut

router = Router(tags=["accounts"])


@router.get("/me", response=UserMeOut, auth=django_auth, operation_id="get_current_user")
def get_me(request: HttpRequest) -> UserMeOut:
    """Return the currently authenticated user's profile and connected social providers."""
    user = cast(User, request.user)
    providers = list(
        user.socialaccount_set.values_list("provider", flat=True).distinct()
    )
    return UserMeOut(
        id=user.id,
        username=user.username,
        email=user.email,
        platform_role=user.platform_role,
        is_site_moderator=user.is_site_moderator,
        date_joined=user.date_joined,
        connected_providers=providers,
    )
