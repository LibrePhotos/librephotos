from unittest.mock import patch

from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.albums.timeline_filter import TimelineFilter, resolve_timeline_filter
from api.metadata.photo_writer import label_tags
from api.metadata.tags import Tags
from api.models import Photo
from api.models.photo_labels import file_labels_of
from api.models.photo_metadata import MetadataEdit, PhotoMetadata
from api.photos.selection import build_photo_queryset
from api.tests.utils import create_test_photo, create_test_photos, create_test_user
from api.timeline.days import day_id


class FileLabelsTest(SimpleTestCase):
    def test_lightroom_names_and_digikam_numbers(self):
        cases = [
            ({"xmp_label": "Red"}, ("red", None)),
            ({"xmp_label": " purple "}, ("purple", None)),
            ({"xmp_label": "Magenta"}, ("purple", None)),
            ({"xmp_label": "To Do", "digikam_color_label": 4}, ("green", None)),
            ({"digikam_color_label": "0"}, ("none", None)),
            ({"digikam_color_label": 2}, (None, None)),
            ({"digikam_pick_label": 3}, (None, "picked")),
            ({"digikam_pick_label": "1"}, (None, "rejected")),
            ({"digikam_pick_label": 2}, (None, "none")),
            ({"rating": -1}, (None, "rejected")),
            ({"rating": 3, "digikam_pick_label": 0}, (None, "none")),
            ({}, (None, None)),
        ]
        for values, (color, pick) in cases:
            with self.subTest(values=values):
                self.assertEqual(
                    {"color_label": color, "pick": pick}, file_labels_of(values)
                )

    def test_tags_written(self):
        self.assertEqual(
            {
                Tags.LABEL_WRITE: "Yellow",
                Tags.COLOR_LABEL_WRITE: 3,
                Tags.PICK_LABEL_WRITE: 1,
            },
            label_tags("yellow", "rejected"),
        )
        self.assertEqual(
            {
                Tags.LABEL_WRITE: "",
                Tags.COLOR_LABEL_WRITE: "",
                Tags.PICK_LABEL_WRITE: 3,
            },
            label_tags("none", "picked"),
        )


class BulkLabelEndpointTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = create_test_user()
        self.other = create_test_user()
        self.client.force_authenticate(user=self.user)
        self.photos = create_test_photos(number_of_photos=3, owner=self.user)
        self.hashes = [photo.image_hash for photo in self.photos]
        self.foreign = create_test_photo(owner=self.other)

    def _post(self, url, **body):
        return self.client.post(url, body, format="json")

    def test_sets_a_color_label_and_records_the_edit(self):
        with patch("api.metadata.edits.queue_field_write") as queued:
            response = self._post(
                "/api/photosedit/color-label/",
                image_hashes=[*self.hashes[:2], self.foreign.image_hash],
                color_label="red",
            )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(2, response.json()["count"])
        labels = dict(Photo.objects.values_list("image_hash", "color_label"))
        self.assertEqual("red", labels[self.hashes[0]])
        self.assertEqual("none", labels[self.hashes[2]])
        self.assertEqual("none", labels[self.foreign.image_hash])
        edits_made = MetadataEdit.objects.filter(field_name="color_label")
        self.assertEqual(2, edits_made.count())
        self.assertEqual({"none"}, set(edits_made.values_list("old_value", flat=True)))
        user, photo_ids, field = queued.call_args.args
        self.assertEqual((self.user, "labels"), (user, field))
        self.assertEqual({p.pk for p in self.photos[:2]}, set(photo_ids))

    def test_pick_by_select_all_touches_only_what_differs(self):
        Photo.objects.filter(pk=self.photos[0].pk).update(pick="rejected")
        response = self._post(
            "/api/photosedit/pick/",
            select_all=True,
            query={},
            excluded_hashes=[self.hashes[2]],
            pick="rejected",
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(1, response.json()["count"])
        picks = dict(Photo.objects.values_list("image_hash", "pick"))
        self.assertEqual("rejected", picks[self.hashes[1]])
        self.assertEqual("none", picks[self.hashes[2]])

    def test_refuses_unknown_values(self):
        for url, body in (
            ("/api/photosedit/color-label/", {"color_label": "orange"}),
            ("/api/photosedit/pick/", {"pick": "maybe"}),
        ):
            with self.subTest(url=url):
                response = self._post(url, image_hashes=self.hashes, **body)
                self.assertEqual(400, response.status_code)

    def test_detail_shows_the_labels_to_the_owner_only(self):
        Photo.objects.filter(pk=self.photos[0].pk).update(
            color_label="blue", pick="picked", public=True
        )
        mine = self.client.get(f"/api/photos/{self.photos[0].pk}/").json()
        self.assertEqual(("blue", "picked"), (mine["color_label"], mine["pick"]))

        visitor = APIClient()
        visitor.force_authenticate(user=self.other)
        theirs = visitor.get(f"/api/photos/{self.photos[0].pk}/").json()
        self.assertEqual(("none", "none"), (theirs["color_label"], theirs["pick"]))

    def test_revert_puts_the_label_back(self):
        with patch("api.metadata.edits.queue_field_write"):
            self._post(
                "/api/photosedit/color-label/",
                image_hashes=self.hashes[:1],
                color_label="green",
            )
        PhotoMetadata.objects.get_or_create(photo=self.photos[0])
        edit = MetadataEdit.objects.get(field_name="color_label")
        with patch("api.metadata.edits.queue_field_write"):
            response = self.client.post(
                f"/api/photos/{self.photos[0].pk}/metadata/revert/{edit.pk}/"
            )

        self.assertEqual(200, response.status_code, response.content)
        self.photos[0].refresh_from_db()
        self.assertEqual("none", self.photos[0].color_label)


class _FakeUser:
    is_authenticated = True
    favorite_min_rating = 4
    photo_labels = "on"

    def __init__(self, default_timeline_filter=None):
        self.default_timeline_filter = default_timeline_filter or {}


class LabelFilterResolveTest(SimpleTestCase):
    def test_params_and_saved_default(self):
        saved = _FakeUser({"pick": "not_rejected", "color_label": "red"})
        self.assertEqual(
            TimelineFilter(color_label="red", pick="not_rejected"),
            resolve_timeline_filter(saved, {"apply_default": "1"}),
        )
        self.assertEqual(
            TimelineFilter(color_label="blue", pick="picked"),
            resolve_timeline_filter(
                saved, {"apply_default": "1", "color_label": "blue", "pick": "picked"}
            ),
        )
        self.assertEqual(
            TimelineFilter(),
            resolve_timeline_filter(_FakeUser(), {"color_label": "x", "pick": "y"}),
        )

    def test_keeps_unlabelled(self):
        self.assertTrue(TimelineFilter(pick="not_rejected").keeps_unlabelled)
        self.assertTrue(TimelineFilter(color_label="none").keeps_unlabelled)
        self.assertFalse(TimelineFilter(pick="picked").keeps_unlabelled)
        self.assertFalse(TimelineFilter(color_label="red").keeps_unlabelled)


class LabelFilterEndpointTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        now = timezone.now()
        self.day = day_id(now.date())
        self.red = create_test_photo(owner=self.user, exif_timestamp=now)
        self.rejected = create_test_photo(owner=self.user, exif_timestamp=now)
        self.picked = create_test_photo(owner=self.user, exif_timestamp=now)
        Photo.objects.filter(pk=self.red.pk).update(color_label="red")
        Photo.objects.filter(pk=self.rejected.pk).update(pick="rejected")
        Photo.objects.filter(pk=self.picked.pk).update(pick="picked")

    def _day(self, params):
        response = self.client.get(f"/api/days/{self.day}/photos/", params)
        self.assertEqual(200, response.status_code, response.content)
        return {item["image_hash"] for item in response.json()["items"]}

    def test_day_pages_and_list_filter_by_labels(self):
        cases = (
            ({"color_label": "red"}, {self.red}),
            ({"pick": "picked"}, {self.picked}),
            ({"pick": "rejected"}, {self.rejected}),
            ({"pick": "not_rejected"}, {self.red, self.picked}),
        )
        for params, expected in cases:
            with self.subTest(params=params):
                hashes = {photo.image_hash for photo in expected}
                self.assertEqual(hashes, self._day(params))
                listed = self.client.get("/api/days/", params).json()["results"]
                self.assertEqual(len(expected), listed[0]["numberOfItems"])

    def test_unknown_filter_value_is_refused(self):
        response = self.client.get("/api/days/", {"pick": "maybe"})
        self.assertEqual(400, response.status_code)

    def test_select_all_matches(self):
        selected = build_photo_queryset(self.user, {"pick": "not_rejected"})
        self.assertEqual({self.red, self.picked}, set(selected))

    def test_saved_default_accepts_labels(self):
        url = f"/api/user/{self.user.id}/"
        ok = {"color_label": "green", "pick": "not_rejected"}
        response = self.client.patch(
            url, {"default_timeline_filter": ok}, format="json"
        )
        self.assertEqual(200, response.status_code, response.content)
        for bad in ({"color_label": "orange"}, {"pick": "none"}, {"pick": True}):
            with self.subTest(bad=bad):
                response = self.client.patch(
                    url, {"default_timeline_filter": bad}, format="json"
                )
                self.assertEqual(400, response.status_code)


class LabelVisibilityTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.photo = create_test_photo(owner=self.user)

    def _shown(self):
        response = self.client.get(f"/api/user/{self.user.pk}/")
        self.assertEqual(200, response.status_code, response.content)
        body = response.json()
        return body["photo_labels"], body["shows_photo_labels"]

    def _mode(self, mode):
        response = self.client.patch(
            f"/api/user/{self.user.pk}/", {"photo_labels": mode}, format="json"
        )
        self.assertEqual(200, response.status_code, response.content)

    def test_auto_shows_the_labels_once_a_photo_has_one(self):
        self.assertEqual(("auto", False), self._shown())
        Photo.objects.filter(pk=self.photo.pk).update(pick="rejected")
        self.assertEqual(("auto", True), self._shown())

    def test_another_users_labels_do_not_count(self):
        other = create_test_photo(owner=create_test_user())
        Photo.objects.filter(pk=other.pk).update(color_label="red")
        self.assertEqual(("auto", False), self._shown())

    def test_on_and_off_win_over_the_library(self):
        self._mode("on")
        self.assertEqual(("on", True), self._shown())
        Photo.objects.filter(pk=self.photo.pk).update(color_label="blue")
        self._mode("off")
        self.assertEqual(("off", False), self._shown())

    def test_unknown_mode_is_refused(self):
        response = self.client.patch(
            f"/api/user/{self.user.pk}/", {"photo_labels": "sometimes"}, format="json"
        )
        self.assertEqual(400, response.status_code)

    def test_a_saved_label_filter_is_ignored_while_the_labels_are_hidden(self):
        self.user.default_timeline_filter = {"color_label": "red", "pick": "picked"}
        self.user.save()
        self.assertEqual(
            TimelineFilter(), resolve_timeline_filter(self.user, {"apply_default": "1"})
        )
        Photo.objects.filter(pk=self.photo.pk).update(color_label="red")
        self.assertEqual(
            TimelineFilter(color_label="red", pick="picked"),
            resolve_timeline_filter(self.user, {"apply_default": "1"}),
        )
        self.user.photo_labels = "off"
        self.user.save()
        self.assertEqual(
            TimelineFilter(), resolve_timeline_filter(self.user, {"apply_default": "1"})
        )
