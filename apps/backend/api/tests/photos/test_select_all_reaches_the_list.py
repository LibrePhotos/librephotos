import itertools
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import Photo, PhotoStack
from api.photos.selection import build_photo_queryset
from api.tests.utils import (
    TEST_MEDIA_ROOT,
    create_test_face,
    create_test_person,
    create_test_photo,
    create_test_stack,
    create_test_user,
    day_photo_ids,
    list_days,
)

SEARCH_URL = "/api/photos/searchlist/"
DAY_LISTS = [
    {},
    {"archived": False},
    {"archived": False, "hide_screenshots": True, "hide_documents": True},
    {"archived": False, "media": "photos"},
    {"archived": True},
    {"favorite": True},
    {"favorite": True, "video": True},
    {"hidden": True},
    {"in_trashcan": True},
    {"in_trashcan": True, "photo": True},
    {"photo": True},
    {"video": True},
    {"is_screenshot": True},
    {"is_document": True},
]
FLAT_LISTS = {
    "/api/photos/no-album/": "no_album",
    "/api/photos/nolocation/": "no_location",
    "/api/photos/notimestamp/": "no_timestamp",
}


def as_url_params(query: dict) -> dict[str, str]:
    return {
        key: str(value).lower() if isinstance(value, bool) else value
        for key, value in query.items()
    }


class SelectAllReachesTheListTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user(favorite_min_rating=4)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.person = create_test_person(name="Alice", cluster_owner=self.user)
        day = timezone.now()
        kinds = [
            {},
            {"video": True},
            {"is_screenshot": True},
            {"is_document": True},
            {"rating": 5},
            {"rating": 5, "video": True},
            {"archived": True},
        ]
        places = [
            {},
            {"hidden": True},
            {"in_trashcan": True},
            {"in_trashcan": True, "removed": True},
        ]
        for kind, place in itertools.product(kinds, places):
            primary = self._photo(exif_timestamp=day, **kind, **place)
            other = self._photo(exif_timestamp=day, **kind, **place)
            self._photo(exif_timestamp=None, **kind, **place)
            stack = create_test_stack(
                owner=self.user,
                stack_type=PhotoStack.StackType.MANUAL,
                primary_photo=primary,
            )
            stack.photos.add(primary, other)
        Photo.objects.filter(removed=True).update(main_file=None)
        for place in places:
            without_file = self._photo(exif_timestamp=day, **place)
            Photo.objects.filter(pk=without_file.pk).update(main_file=None)
        create_test_photo(owner=create_test_user(), exif_timestamp=day)

    def _photo(self, **fields) -> Photo:
        photo = create_test_photo(owner=self.user, **fields)
        photo.files.add(photo.main_file)
        create_test_face(photo=photo, person=self.person)
        return photo

    def _selected(self, query: dict) -> list[str]:
        photos = build_photo_queryset(self.user, query)
        return sorted(str(pk) for pk in photos.values_list("pk", flat=True))

    def test_a_list_by_date(self) -> None:
        for query in [
            *DAY_LISTS,
            {"person": self.person.pk},
            {"folder": TEST_MEDIA_ROOT},
        ]:
            with self.subTest(query=query):
                params = as_url_params(query)
                listed = [
                    photo_id
                    for day in list_days(self.client, params)
                    for photo_id in day_photo_ids(self.client, day["id"], params)
                ]
                self.assertTrue(listed)
                self.assertEqual(self._selected(query), sorted(listed))

    def test_a_list_of_pages(self) -> None:
        for url, flag in FLAT_LISTS.items():
            for media in ({}, {"video": True}):
                with self.subTest(url=url, media=media):
                    body = self.client.get(
                        url, {**as_url_params(media), "page_size": 200}
                    ).json()
                    listed = [photo["id"] for photo in body["results"]]
                    self.assertTrue(listed)
                    self.assertIsNone(body["next"])
                    query = {flag: True, "show_all_stack_photos": True, **media}
                    self.assertEqual(self._selected(query), sorted(listed))

    def test_the_videos_by_size(self) -> None:
        body = self.client.get(SEARCH_URL, {"video": "true", "sort": "largest"}).json()

        listed = sorted(photo["id"] for photo in body["results"])
        query = {"video": True, "show_all_stack_photos": True}
        self.assertEqual(len(listed), body["count"])
        self.assertEqual(self._selected(query), listed)

    def test_filters_without_words_count_what_a_capped_answer_leaves_out(self) -> None:
        self.user.semantic_search_topk = 100
        self.user.save()
        query = {"rating_min": 5, "show_all_stack_photos": True}
        matches = len(self._selected(query))
        for sort, cap in (("newest", 3), ("oldest", 3), ("newest", matches)):
            with (
                self.subTest(sort=sort, cap=cap),
                patch("api.views.search.MAX_RESULTS", cap),
            ):
                body = self.client.get(
                    SEARCH_URL, {"rating_min": 5, "sort": sort}
                ).json()
                self.assertEqual(cap, len(body["results"]))
                self.assertEqual(matches, body["count"])
