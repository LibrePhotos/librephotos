from django.db import connection

LIBRARY_FOLDERS_LOCK_KEY = 0x4C4C4942


def hold_library_folders() -> None:
    _advisory_lock("pg_advisory_xact_lock")


def share_library_folders() -> None:
    _advisory_lock("pg_advisory_xact_lock_shared")


def _advisory_lock(function: str) -> None:
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT {function}(%s)", [LIBRARY_FOLDERS_LOCK_KEY])
