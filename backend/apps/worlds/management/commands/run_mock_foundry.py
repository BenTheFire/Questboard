"""Live Mock Foundry VTT v14.366 Bridge Simulator & Asset Server for local development.

Connects to Bloodstone over `/ws/foundry/bridge/` using the exact same protocol as the real
`bloodstone-bridge` Foundry module, and serves local SVG portraits/icons on port 30000.
"""

from __future__ import annotations

import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import websockets
from django.core.management.base import BaseCommand

from apps.worlds.mock_foundry_data import DEV_BRIDGE_TOKENS, MockFoundryWorldEngine

SVG_PALETTE: dict[str, tuple[str, str]] = {
    "lyra": ("#0ea5e9", "LD"),
    "thorin": ("#10b981", "TS"),
    "seren": ("#a855f7", "SS"),
    "boss": ("#c82d42", "HV"),
    "rapier": ("#94a3b8", "SW"),
    "bow": ("#d97706", "BW"),
    "hammer": ("#eab308", "HM"),
    "leather": ("#a16207", "AR"),
    "shield": ("#64748b", "SH"),
    "potion": ("#ef4444", "HP"),
    "lockpicks": ("#78716c", "TT"),
    "hand": ("#38bdf8", "MH"),
    "owl": ("#f59e0b", "FF"),
    "spark": ("#ec4899", "SB"),
    "mist": ("#22d3ee", "MS"),
    "dagger": ("#f43f5e", "SA"),
    "dodge": ("#14b8a6", "UD"),
    "heal": ("#4ade80", "LH"),
    "bless": ("#facc15", "BL"),
}


def _render_mock_svg(path: str) -> bytes:
    stem = path.rsplit("/", 1)[-1].split(".", 1)[0].lower()
    bg, label = SVG_PALETTE.get(stem, ("#7c2d12", (stem[:2] or "FV").upper()))
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">'
        f'<rect width="96" height="96" rx="18" fill="{bg}"/>'
        '<rect x="4" y="4" width="88" height="88" rx="14" fill="none" '
        'stroke="rgba(255,255,255,0.28)" stroke-width="3"/>'
        f'<text x="48" y="58" text-anchor="middle" font-family="system-ui,sans-serif" '
        f'font-size="32" font-weight="800" fill="#ffffff">{label}</text>'
        "</svg>"
    )
    return svg.encode("utf-8")


class _MockFoundryAssetHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        body = _render_mock_svg(self.path)
        self.send_response(200)
        self.send_header("Content-Type", "image/svg+xml")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        return


class Command(BaseCommand):
    help = "Run a live Mock Foundry VTT v14.366 Bridge client + local SVG asset server."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument(
            "--world",
            default="curse-of-bloodstone",
            help="Bloodstone World slug to connect as (default: curse-of-bloodstone).",
        )
        parser.add_argument(
            "--token",
            default="",
            help="Bridge token (defaults to the seeded dev token for --world).",
        )
        parser.add_argument(
            "--server",
            default="ws://127.0.0.1:8000/ws/foundry/bridge/",
            help="Bloodstone Bridge WebSocket URL (default: ws://127.0.0.1:8000/ws/foundry/bridge/).",
        )
        parser.add_argument(
            "--asset-port",
            type=int,
            default=30000,
            help="Port for the mock Foundry portrait/icon HTTP server (default: 30000).",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        world_slug = str(options["world"]).strip()
        token = str(options["token"]).strip() or DEV_BRIDGE_TOKENS.get(world_slug, "")
        server_url = str(options["server"]).strip()
        asset_port = int(options["asset_port"])

        if not token:
            self.stderr.write(
                self.style.ERROR("Provide --token <bsb_...> or run `seed_dev_world` first.")
            )
            return

        engine = MockFoundryWorldEngine(world_slug)

        http_server = ThreadingHTTPServer(("127.0.0.1", asset_port), _MockFoundryAssetHandler)
        http_thread = threading.Thread(target=http_server.serve_forever, daemon=True)
        http_thread.start()
        self.stdout.write(
            self.style.SUCCESS(
                f"[Mock Foundry v14.366] Asset server listening on http://127.0.0.1:{asset_port}"
            )
        )

        try:
            asyncio.run(self._run_bridge_loop(server_url, world_slug, token, engine))
        except KeyboardInterrupt:
            self.stdout.write("\n[Mock Foundry v14.366] Shutting down (World will go Offline)...")
        finally:
            http_server.shutdown()

    async def _run_bridge_loop(
        self,
        server_url: str,
        world_slug: str,
        token: str,
        engine: MockFoundryWorldEngine,
    ) -> None:
        backoff = 2
        while True:
            try:
                self.stdout.write(f"[Mock Foundry v14.366] Connecting to {server_url}...")
                async with websockets.connect(server_url) as ws:
                    backoff = 2
                    await ws.send(
                        json.dumps(
                            {
                                "type": "bridge.auth",
                                "world_slug": world_slug,
                                "token": token,
                            }
                        )
                    )
                    async for raw in ws:
                        msg = json.loads(str(raw))
                        mtype = msg.get("type")
                        if mtype == "bridge.ready":
                            self.stdout.write(
                                self.style.SUCCESS(
                                    f"[Mock Foundry v14.366] ONLINE as '{world_slug}'. "
                                    "Pushing full sync..."
                                )
                            )
                            await ws.send(
                                json.dumps(
                                    {"type": "sync.full", "data": engine.full_sync_payload()}
                                )
                            )
                        elif mtype == "sync.ack":
                            self.stdout.write(
                                f"[Mock Foundry v14.366] Full sync ACK: {msg.get('counts')}"
                            )
                        elif mtype == "cmd":
                            req_id = msg.get("request_id")
                            ctype = str(msg.get("command_type") or "")
                            fuid = str(msg.get("foundry_user_id") or "")
                            raw_payload = msg.get("payload")
                            payload = raw_payload if isinstance(raw_payload, dict) else {}
                            try:
                                result_data, followups = engine.execute_command(
                                    command_type=ctype,
                                    foundry_user_id=fuid,
                                    payload=payload,
                                )
                                await ws.send(
                                    json.dumps(
                                        {
                                            "type": "cmd.result",
                                            "request_id": req_id,
                                            "ok": True,
                                            "data": result_data,
                                        }
                                    )
                                )
                                for frame in followups:
                                    await ws.send(json.dumps(frame))
                                self.stdout.write(
                                    f"[Mock Foundry v14.366] Executed {ctype} for {fuid} -> OK"
                                )
                            except Exception as exc:
                                await ws.send(
                                    json.dumps(
                                        {
                                            "type": "cmd.result",
                                            "request_id": req_id,
                                            "ok": False,
                                            "error": str(exc),
                                        }
                                    )
                                )
                                self.stderr.write(
                                    f"[Mock Foundry v14.366] Command {ctype} failed: {exc}"
                                )
            except Exception as exc:
                self.stderr.write(
                    f"[Mock Foundry v14.366] Disconnected ({exc}). Retrying in {backoff}s..."
                )
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 15)
