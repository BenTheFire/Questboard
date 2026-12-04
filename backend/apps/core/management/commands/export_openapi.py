"""Export Django Ninja OpenAPI schema JSON for frontend TypeScript codegen & CI."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandParser

from config.api import api


class Command(BaseCommand):
    help = "Export the Django Ninja OpenAPI 3.1 schema as deterministic JSON."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--output",
            type=str,
            default="",
            help="Optional file path to write the OpenAPI schema JSON.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        schema = api.get_openapi_schema()
        serialized = json.dumps(schema, indent=2, sort_keys=True) + "\n"

        output_path: str = options["output"]
        if output_path:
            target = Path(output_path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(serialized, encoding="utf-8")
            self.stdout.write(self.style.SUCCESS(f"Exported OpenAPI schema to {target}"))
        else:
            self.stdout.write(serialized)
