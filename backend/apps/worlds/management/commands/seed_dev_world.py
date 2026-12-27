"""Management command seeding local dev accounts, Foundry Worlds, and 5etools-style snapshots."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.scheduler.models import ScheduledSession, WorldAvailability
from apps.worlds.mock_foundry_data import (
    DEV_BRIDGE_TOKENS,
    build_curse_of_bloodstone_sync,
    build_vault_of_echoes_sync,
)
from apps.worlds.models import FoundryWorld, WorldMember, WorldRole
from apps.worlds.sync import ingest_full_sync


class Command(BaseCommand):
    help = "Seed local development users, two Foundry Worlds, and realistic dnd5e cached snapshots."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument(
            "--force",
            action="store_true",
            help="Allow running even when DEBUG=False (use only in local/staging dev).",
        )
        parser.add_argument(
            "--mock-foundry-url",
            default="http://127.0.0.1:30000",
            help="Base URL of the mock Foundry asset server (default: http://127.0.0.1:30000).",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        if not settings.DEBUG and not options["force"]:
            raise CommandError(
                "Refusing to seed dev data when DEBUG=False (pass --force to override)."
            )

        mock_url = str(options["mock_foundry_url"]).rstrip("/")

        with transaction.atomic():
            dm = self._upsert_user("dm", "dm@bloodstone.dev", "bloodstone123!", is_staff=True)
            alice = self._upsert_user("alice", "alice@bloodstone.dev", "bloodstone123!")
            bob = self._upsert_user("bob", "bob@bloodstone.dev", "bloodstone123!")

            w1 = self._upsert_world(
                slug="curse-of-bloodstone",
                title="Curse of Bloodstone",
                description="Primary local dev Foundry v14.366 World (5e / Plutonium fixtures).",
                foundry_base_url=mock_url,
                raw_token=DEV_BRIDGE_TOKENS["curse-of-bloodstone"],
                creator=dm,
            )
            self._upsert_member(w1, dm, WorldRole.DM, "fu_dm", "#c82d42")
            self._upsert_member(w1, alice, WorldRole.PLAYER, "fu_alice", "#38bdf8")
            self._upsert_member(w1, bob, WorldRole.PLAYER, "fu_bob", "#34d399")
            counts1 = ingest_full_sync(w1, build_curse_of_bloodstone_sync())

            w2 = self._upsert_world(
                slug="vault-of-echoes",
                title="Vault of Echoes",
                description=(
                    "Secondary cached World for testing World-switching & offline browsing."
                ),
                foundry_base_url=mock_url,
                raw_token=DEV_BRIDGE_TOKENS["vault-of-echoes"],
                creator=dm,
            )
            self._upsert_member(w2, dm, WorldRole.DM, "fu_dm", "#c82d42")
            self._upsert_member(w2, alice, WorldRole.PLAYER, "fu_alice", "#a855f7")
            counts2 = ingest_full_sync(w2, build_vault_of_echoes_sync())

            # Seed sample availability & 1 scheduled session in World 1
            today = timezone.now().date()
            all_free_day = today + timedelta(days=3)
            partial_day = today + timedelta(days=5)
            WorldAvailability.objects.get_or_create(world=w1, user=dm, date=all_free_day)
            WorldAvailability.objects.get_or_create(world=w1, user=alice, date=all_free_day)
            WorldAvailability.objects.get_or_create(world=w1, user=bob, date=all_free_day)
            WorldAvailability.objects.get_or_create(world=w1, user=alice, date=partial_day)

            sess_start = datetime(
                all_free_day.year, all_free_day.month, all_free_day.day, 19, 0, tzinfo=UTC
            )
            ScheduledSession.objects.get_or_create(
                world=w1,
                title="Assault on the Sanguine Spire",
                defaults={
                    "created_by": dm,
                    "description": "Bring level 5 sheets and plenty of healing potions!",
                    "start_at": sess_start,
                    "end_at": sess_start + timedelta(hours=3),
                    "location": "Foundry VTT — Curse of Bloodstone",
                },
            )

        self.stdout.write(self.style.SUCCESS("Local Foundry dev environment seeded!"))
        self.stdout.write("")
        self.stdout.write("Dev Accounts (password for all: bloodstone123!):")
        self.stdout.write("  - dm    (dm@bloodstone.dev)    -> World DM in both Worlds")
        self.stdout.write(
            "  - alice (alice@bloodstone.dev) -> Player (Lyra Dusk / Seren Starweaver)"
        )
        self.stdout.write("  - bob   (bob@bloodstone.dev)   -> Player (Thorin Stonebeard)")
        self.stdout.write("")
        self.stdout.write(
            f"World 1: {w1.slug} -> synced {counts1} | token: {DEV_BRIDGE_TOKENS[w1.slug]}"
        )
        self.stdout.write(
            f"World 2: {w2.slug} -> synced {counts2} | token: {DEV_BRIDGE_TOKENS[w2.slug]}"
        )

    def _upsert_user(
        self, username: str, email: str, password: str, *, is_staff: bool = False
    ) -> User:
        user, created = User.objects.get_or_create(
            username=username,
            defaults={"email": email, "is_staff": is_staff},
        )
        if created:
            user.set_password(password)
            user.save()
        return user

    def _upsert_world(
        self,
        *,
        slug: str,
        title: str,
        description: str,
        foundry_base_url: str,
        raw_token: str,
        creator: User,
    ) -> FoundryWorld:
        digest = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        world, _ = FoundryWorld.objects.update_or_create(
            slug=slug,
            defaults={
                "title": title,
                "description": description,
                "foundry_base_url": foundry_base_url,
                "bridge_token_hash": digest,
                "bridge_token_prefix": raw_token[:12],
                "created_by": creator,
            },
        )
        return world

    def _upsert_member(
        self,
        world: FoundryWorld,
        user: User,
        role: str,
        foundry_user_id: str,
        color: str,
    ) -> WorldMember:
        member, _ = WorldMember.objects.update_or_create(
            world=world,
            user=user,
            defaults={
                "role": role,
                "foundry_user_id": foundry_user_id,
                "color": color,
            },
        )
        return member
