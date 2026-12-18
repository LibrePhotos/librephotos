from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import asdict
from typing import Any

from api.models.photo import Photo
from api.models.photo_book import PhotoBook
from api.models.user import User
from api.photo_books.photos import describe, face_focus, owned_photos
from api.serializers.fields import loaded_count
from api.serializers.simple import THUMBNAIL_VERSION, thumbnail_version_annotation


def _photos(user: User, photo_ids: Iterable[str]) -> list[Photo]:
    ids = list(dict.fromkeys(photo_ids))
    if not ids:
        return []
    return list(
        owned_photos(user, ids).annotate(
            **{THUMBNAIL_VERSION: thumbnail_version_annotation()}
        )
    )


def photo_map(user: User, photo_ids: Iterable[str]) -> dict[str, dict[str, Any]]:
    answer = {}
    photos = _photos(user, photo_ids)
    focus = face_focus(photos)
    for photo in photos:
        if photo.video:
            continue
        entry = asdict(describe(photo, focus.get(str(photo.pk))))
        entry["thumbnail_version"] = loaded_count(photo, THUMBNAIL_VERSION)
        answer[str(photo.pk)] = entry
    return answer


def _pages(book: PhotoBook) -> list[dict[str, Any]]:
    pages = book.document.get("pages") if isinstance(book.document, dict) else None
    if not isinstance(pages, list):
        return []
    return [page for page in pages if isinstance(page, dict)]


def _page_photo_ids(page: dict[str, Any]) -> list[str]:
    items = page.get("items")
    if not isinstance(items, list):
        return []
    return [
        item["photo_id"]
        for item in items
        if isinstance(item, dict) and isinstance(item.get("photo_id"), str)
    ]


def _book_photo_ids(book: PhotoBook) -> list[str]:
    return list(
        dict.fromkeys(
            photo_id for page in _pages(book) for photo_id in _page_photo_ids(page)
        )
    )


def _cover(book: PhotoBook) -> dict[str, Any]:
    pages = _pages(book)
    return pages[0] if pages else {"id": "p1", "background": "#ffffff", "items": []}


def _size(book: PhotoBook) -> str:
    size = book.document.get("size") if isinstance(book.document, dict) else None
    return size if isinstance(size, str) else "a4-landscape"


def _summary(book: PhotoBook, photos: dict[str, dict[str, Any]]) -> dict[str, Any]:
    cover = _cover(book)
    return {
        "id": book.pk,
        "title": book.title,
        "size": _size(book),
        "page_count": len(_pages(book)),
        "photo_count": len(_book_photo_ids(book)),
        "cover": cover,
        "photos": {
            photo_id: photos[photo_id]
            for photo_id in dict.fromkeys(_page_photo_ids(cover))
            if photo_id in photos
        },
        "version": book.version,
        "updated_at": book.updated_at,
    }


def summaries(user: User, books: Sequence[PhotoBook]) -> list[dict[str, Any]]:
    cover_ids = [
        photo_id for book in books for photo_id in _page_photo_ids(_cover(book))
    ]
    photos = photo_map(user, cover_ids)
    return [_summary(book, photos) for book in books]


def detail(user: User, book: PhotoBook) -> dict[str, Any]:
    photos = photo_map(user, _book_photo_ids(book))
    return {**_summary(book, photos), "photos": photos, "document": book.document}
