"""Enable PostgreSQL pg_trgm extension for typo-tolerant layered ruleset search."""

from typing import Any

from django.db import migrations


def enable_pg_trgm(apps: Any, schema_editor: Any) -> None:
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm;")


def noop_reverse(apps: Any, schema_editor: Any) -> None:
    pass


class Migration(migrations.Migration):
    initial = True
    dependencies: list[tuple[str, str]] = []
    operations = [
        migrations.RunPython(enable_pg_trgm, reverse_code=noop_reverse),
    ]
