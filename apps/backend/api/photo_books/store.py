from __future__ import annotations

import uuid

from django.db import transaction

from api.models.photo_book import PhotoBook
from api.models.user import User
from api.photo_books.document import (
    Document,
    DocumentError,
    Json,
    PhotoItem,
    document_to_json,
    parse_document,
)
from api.photo_books.photos import owned_photo_map


class PhotoBookMovedOnError(Exception):
    def __init__(self, version: int) -> None:
        super().__init__(f"The photo book is at version {version}.")
        self.version = version


def stored_photo_ids(stored: Json) -> set[str]:
    try:
        return set(parse_document(stored).photo_ids())
    except DocumentError:
        return set()


def check_photos(
    user: User, document: Document, kept: frozenset[str] = frozenset()
) -> None:
    photos = owned_photo_map(user, document.photo_ids())
    for page_index, page in enumerate(document.pages):
        for item_index, item in enumerate(page.items):
            if not isinstance(item, PhotoItem) or item.photo_id is None:
                continue
            photo = photos.get(item.photo_id)
            if photo is None and item.photo_id in kept:
                continue
            if photo is None or photo.video:
                raise DocumentError(
                    f"document.pages.{page_index}.items.{item_index}.photo_id",
                    "Not one of your photos." if photo is None else "This is a video.",
                    "unknown_photo",
                )


def create_book(user: User, title: str, document: Document) -> PhotoBook:
    check_photos(user, document)
    return PhotoBook.objects.create(
        owner=user, title=title, document=document_to_json(document)
    )


def save_book(
    book_id: uuid.UUID, user: User, title: str, document: Document, base_version: int
) -> PhotoBook:
    with transaction.atomic():
        book = PhotoBook.objects.owned_by(user).select_for_update().get(pk=book_id)
        if book.version != base_version:
            raise PhotoBookMovedOnError(book.version)
        check_photos(user, document, frozenset(stored_photo_ids(book.document)))
        book.title = title
        book.document = document_to_json(document)
        book.version += 1
        book.save(update_fields=["title", "document", "version", "updated_at"])
    return book


def duplicate_book(book_id: uuid.UUID, user: User, title: str | None) -> PhotoBook:
    book = PhotoBook.objects.owned_by(user).get(pk=book_id)
    return PhotoBook.objects.create(
        owner=user, title=title or book.title, document=book.document
    )


def delete_book(book_id: uuid.UUID, user: User) -> None:
    PhotoBook.objects.owned_by(user).filter(pk=book_id).delete()
