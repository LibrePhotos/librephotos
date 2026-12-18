from __future__ import annotations

import json
import os
import uuid
from datetime import UTC, datetime

from django.db import connection
from django.test.utils import CaptureQueriesContext

from api.models import PhotoBook, PhotoEdit
from api.tests.photo_books.fixtures import (
    PhotoBookTestCase,
    book_document,
    error,
    jpeg,
    photo_item,
    text_item,
)
from api.tests.utils import create_test_photo


class PhotoBookCrudTest(PhotoBookTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.first = self.photo_file(jpeg(), width=4000, height=3000)
        self.second = self.photo_file(jpeg(), width=3000, height=4000)

    def document(self) -> dict:
        return book_document(
            [photo_item("a", str(self.first.pk)), text_item("t")],
            [photo_item("b", str(self.second.pk)), photo_item("c", str(self.first.pk))],
        )

    def test_create_answers_the_book_with_every_photo_it_uses(self):
        response = self.create(self.document())
        self.assertEqual(response.status_code, 201, response.content)
        book = response.json()
        self.assertEqual(book["version"], 1)
        self.assertEqual(book["size"], "a4-landscape")
        self.assertEqual(book["page_count"], 2)
        self.assertEqual(book["photo_count"], 2)
        self.assertEqual(book["cover"], self.document()["pages"][0])
        self.assertEqual(book["document"], self.document())
        self.assertEqual(set(book["photos"]), {str(self.first.pk), str(self.second.pk)})
        entry = book["photos"][str(self.second.pk)]
        self.assertEqual((entry["width"], entry["height"]), (3000, 4000))
        self.assertEqual(entry["image_hash"], self.second.image_hash)
        self.assertEqual(entry["thumbnail_version"], 0)
        self.assertTrue(entry["available"])

    def test_list_has_the_cover_photos_only_last_changed_first(self):
        older = self.create(book_document([]), title="Older").json()
        newer = self.create(self.document(), title="Newer").json()
        listed = self.client.get("/api/photo-books/").json()
        self.assertEqual([book["id"] for book in listed], [newer["id"], older["id"]])
        self.assertEqual(list(listed[0]["photos"]), [str(self.first.pk)])
        self.assertNotIn("document", listed[0])
        self.assertEqual(listed[1]["photos"], {})

    def test_save_bumps_the_version_and_refuses_a_stale_one(self):
        book = self.create(self.document()).json()
        changed = book_document([text_item("only")])
        saved = self.save(book, changed, title="Renamed")
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(saved.json()["version"], 2)
        self.assertEqual(saved.json()["title"], "Renamed")
        self.assertEqual(saved.json()["photos"], {})
        stale = self.save(book, self.document())
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(error(stale)["code"], "photo_book_moved_on")
        self.assertEqual(error(stale)["version"], "2")
        stored = PhotoBook.objects.get(pk=book["id"])
        self.assertEqual((stored.version, stored.document), (2, changed))

    def test_duplicate_copies_the_document_with_a_new_title(self):
        book = self.create(self.document()).json()
        response = self.client.post(
            f"/api/photo-books/{book['id']}/duplicate/",
            {"title": "Copy"},
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.content)
        copy = response.json()
        self.assertNotEqual(copy["id"], book["id"])
        self.assertEqual((copy["title"], copy["version"]), ("Copy", 1))
        self.assertEqual(copy["document"], book["document"])
        untitled = self.client.post(
            f"/api/photo-books/{book['id']}/duplicate/", {}, format="json"
        )
        self.assertEqual(untitled.json()["title"], "Norway")

    def test_delete_keeps_the_photos(self):
        book = self.create(self.document()).json()
        response = self.client.delete(f"/api/photo-books/{book['id']}/")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(PhotoBook.objects.filter(pk=book["id"]).exists())
        self.first.refresh_from_db()
        self.assertEqual(
            self.client.get(f"/api/photo-books/{book['id']}/").status_code, 404
        )

    def test_an_invalid_document_names_its_field(self):
        document = self.document()
        document["pages"][0]["items"][0]["zoom"] = 9
        response = self.create(document)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(error(response)["code"], "invalid_document")
        self.assertEqual(error(response)["field"], "document.pages.0.items.0.zoom")

    def test_a_lone_surrogate_and_a_huge_integer_answer_400(self):
        document = book_document([text_item("t1")])
        document["pages"][0]["items"][0]["text"] = "a\ud83d"
        body = json.dumps({"title": "Norway", "document": document})
        response = self.client.post(
            "/api/photo-books/", body, content_type="application/json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(error(response)["field"], "document.pages.0.items.0.text")
        document = self.document()
        document["pages"][0]["items"][0]["x"] = 10**400
        response = self.create(document)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(error(response)["field"], "document.pages.0.items.0.x")

    def test_a_document_over_512_kib_is_too_large(self):
        page = [{**text_item(f"t{n}"), "text": "x" * 2000} for n in range(40)]
        pages = [
            [{**item, "id": f"{item['id']}-{p}"} for item in page] for p in range(7)
        ]
        response = self.create(book_document(*pages))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(error(response)["code"], "too_large")

    def test_a_video_is_refused(self):
        video = self.photo_file(b"not really a video", ".mp4", video=True)
        response = self.create(book_document([photo_item("v", str(video.pk))]))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(error(response)["code"], "unknown_photo")
        self.assertEqual(error(response)["field"], "document.pages.0.items.0.photo_id")

    def test_trashed_and_missing_photos_stay_in_the_book(self):
        trashed = self.photo_file(jpeg(), in_trashcan=True)
        missing = self.photo_file(jpeg())
        os.remove(missing.main_file.path)
        response = self.create(
            book_document(
                [photo_item("a", str(trashed.pk)), photo_item("b", str(missing.pk))]
            )
        )
        self.assertEqual(response.status_code, 201, response.content)
        photos = response.json()["photos"]
        self.assertFalse(photos[str(trashed.pk)]["available"])
        self.assertFalse(photos[str(missing.pk)]["available"])

    def test_a_photo_deleted_since_the_last_save_does_not_stop_the_next_save(self):
        document = self.document()
        book = self.create(document).json()
        self.second.delete()
        saved = self.save(book, document)
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(list(saved.json()["photos"]), [str(self.first.pk)])

    def test_an_empty_frame_has_no_photo(self):
        response = self.create(book_document([photo_item("a", None)]))
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["photo_count"], 0)


class PhotoBookOwnerTest(PhotoBookTestCase):
    def test_another_users_book_is_404_everywhere(self):
        theirs = PhotoBook.objects.create(owner=self.other, title="Theirs")
        url = f"/api/photo-books/{theirs.pk}/"
        body = {"title": "x", "document": book_document([]), "base_version": 1}
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.put(url, body, format="json").status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.assertEqual(
            self.client.post(f"{url}duplicate/", {}, format="json").status_code, 404
        )
        self.assertEqual(self.client.get("/api/photo-books/").json(), [])
        theirs.refresh_from_db()
        self.assertEqual((theirs.title, theirs.version), ("Theirs", 1))

    def test_a_victims_photo_in_a_document_is_unknown(self):
        victims = self.photo_file(jpeg(), owner=self.other)
        response = self.create(book_document([photo_item("a", str(victims.pk))]))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(error(response)["code"], "unknown_photo")
        photos = self.client.post(
            "/api/photo-books/photos/", {"photo_ids": [str(victims.pk)]}, format="json"
        )
        self.assertEqual(photos.json(), {"photos": {}})

    def test_an_unknown_book_is_404(self):
        self.assertEqual(
            self.client.get(f"/api/photo-books/{uuid.uuid4()}/").status_code, 404
        )


class PhotoBookPhotosTest(PhotoBookTestCase):
    def test_the_photos_map_says_what_a_caption_is_filled_from(self):
        taken = datetime(2026, 7, 4, 10, 30, tzinfo=UTC)
        photo = self.photo_file(
            jpeg(),
            width=4000,
            height=3000,
            exif_timestamp=taken,
            search_location="Bryggen / Nordnes, Bergen, Vestland, Norway",
            captions_json={"user_caption": "Harbour at dawn", "im2txt": "a boat"},
        )
        plain = self.photo_file(jpeg(), captions_json={"user_caption": "  "})
        response = self.client.post(
            "/api/photo-books/photos/",
            {"photo_ids": [str(photo.pk), str(plain.pk)]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        entry = response.json()["photos"][str(photo.pk)]
        self.assertEqual(entry["taken_at"], "2026-07-04T10:30:00Z")
        self.assertEqual(entry["place"], "Bryggen, Bergen")
        self.assertEqual(entry["caption"], "Harbour at dawn")
        other = response.json()["photos"][str(plain.pk)]
        self.assertEqual((other["place"], other["caption"]), (None, None))
        self.assertEqual((other["width"], other["height"]), (None, None))

    def test_an_edited_photo_has_the_size_of_its_edited_picture(self):
        photo = self.photo_file(jpeg(), width=4000, height=3000)
        PhotoEdit.objects.create(
            photo=photo,
            version=3,
            rendition=PhotoEdit.Rendition.READY,
            width=2000,
            height=2400,
        )
        entry = self.client.post(
            "/api/photo-books/photos/", {"photo_ids": [str(photo.pk)]}, format="json"
        ).json()["photos"][str(photo.pk)]
        self.assertEqual((entry["width"], entry["height"]), (2000, 2400))
        self.assertEqual(entry["thumbnail_version"], 7)

    def test_the_photos_map_takes_the_same_queries_for_many_photos(self):
        def queries(count: int) -> int:
            photos = [
                self.photo_file(
                    jpeg(),
                    width=10,
                    height=10,
                    search_location="Bergen, Norway",
                    captions_json={"user_caption": "x"},
                )
                for _ in range(count)
            ]
            for photo in photos:
                PhotoEdit.objects.create(photo=photo, version=1)
            body = {"photo_ids": [str(photo.pk) for photo in photos]}
            with CaptureQueriesContext(connection) as captured:
                response = self.client.post(
                    "/api/photo-books/photos/", body, format="json"
                )
            self.assertEqual(len(response.json()["photos"]), count)
            return len(captured.captured_queries)

        self.assertEqual(queries(2), queries(12))

    def test_a_list_of_books_takes_the_same_queries_for_many_books(self):
        def queries(count: int) -> int:
            for _ in range(count):
                photo = create_test_photo(owner=self.user)
                self.create(book_document([photo_item("a", str(photo.pk))]))
            with CaptureQueriesContext(connection) as captured:
                listed = self.client.get("/api/photo-books/").json()
            self.assertTrue(all(len(book["photos"]) == 1 for book in listed))
            return len(captured.captured_queries)

        self.assertEqual(queries(1), queries(5))
