import base64
import datetime

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import DeletionLog, Photo, User
from api.tests.utils import (
    create_test_photo,
    create_test_photos,
    create_test_user,
    legacy_sync_cursor,
)
from api.views.sync import CURSOR_OVERLAP, SyncCursor

PHOTOS_URL = "/api/sync/photos/"


class Pass:
    def __init__(self, client: APIClient, cursor: str | None, page_size: int) -> None:
        self.ids: list[str] = []
        self.tombstones: list[str] = []
        self.statuses: list[int] = []
        self.cursor = cursor
        loop = cursor
        while True:
            params: dict[str, object] = {"page_size": page_size}
            if loop:
                params["cursor"] = loop
            response = client.get(PHOTOS_URL, params)
            self.statuses.append(response.status_code)
            if response.status_code != 200:
                return
            body = response.json()
            self.ids += [item["id"] for item in body["items"]]
            self.tombstones += body["tombstones"]
            loop = body["next_cursor"]
            self.cursor = body.get("resume_cursor") or loop or self.cursor
            if loop is None:
                return


class SyncTestCase(TestCase):
    def setUp(self) -> None:
        self.user: User = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def sync(self, cursor: str | None = None, page_size: int = 1000) -> Pass:
        result = Pass(self.client, cursor, page_size)
        self.assertEqual({200}, set(result.statuses))
        return result

    def stamp(self, photo: Photo, at: datetime.datetime) -> None:
        Photo.objects.filter(pk=photo.pk).update(last_modified=at, rating=4)


class ChangeCommittedLateTest(SyncTestCase):
    def test_a_change_stamped_before_a_pulled_change_is_served_next_pass(self):
        late, early = create_test_photos(number_of_photos=2, owner=self.user)
        seed = self.sync()
        stamp_late = timezone.now()
        stamp_early = stamp_late + datetime.timedelta(seconds=1)

        self.stamp(early, stamp_early)
        first = self.sync(seed.cursor)
        self.stamp(late, stamp_late)
        second = self.sync(first.cursor)

        self.assertIn(str(early.pk), first.ids)
        self.assertIn(str(late.pk), second.ids)

    def test_a_deletion_stamped_before_a_pulled_change_is_served_next_pass(self):
        gone, early = create_test_photos(number_of_photos=2, owner=self.user)
        seed = self.sync()
        deleted_at = timezone.now()

        self.stamp(early, deleted_at + datetime.timedelta(seconds=1))
        first = self.sync(seed.cursor)
        gone_id = str(gone.pk)
        gone.delete()
        DeletionLog.objects.filter(entity_id=gone_id).update(deleted_at=deleted_at)
        second = self.sync(first.cursor)

        self.assertIn(gone_id, second.tombstones)

    def test_a_pass_ends_on_its_first_short_page(self):
        create_test_photos(number_of_photos=3, owner=self.user)
        seed = self.sync()

        again = self.sync(seed.cursor, page_size=10)

        self.assertEqual(1, len(again.statuses))
        self.assertEqual(3, len(set(again.ids)))


class OverlapEdgeTest(SyncTestCase):
    def test_a_late_commit_inside_the_overlap_is_served_and_one_outside_is_not(self):
        inside, outside, fresh = create_test_photos(number_of_photos=3, owner=self.user)
        self.stamp(fresh, timezone.now())
        seed = self.sync()
        cursor = SyncCursor.decode(seed.cursor or "")
        second = datetime.timedelta(seconds=1)

        self.stamp(inside, cursor.anchor - CURSOR_OVERLAP + second)
        self.stamp(outside, cursor.anchor - CURSOR_OVERLAP - second)
        again = self.sync(seed.cursor)

        self.assertIn(str(inside.pk), again.ids)
        self.assertNotIn(str(outside.pk), again.ids)


class DeletionDuringAPassTest(SyncTestCase):
    def test_a_deletion_during_a_multi_page_pass_reaches_the_next_pass(self):
        first, second, third = create_test_photos(number_of_photos=3, owner=self.user)
        seed = self.sync()
        start = self.client.get(PHOTOS_URL, {"cursor": seed.cursor, "page_size": 1})
        page = start.json()
        first_id, third_id = str(first.pk), str(third.pk)

        first.delete()
        third.delete()
        rest = Pass(self.client, page["next_cursor"], 1)
        after = self.sync(rest.cursor)

        self.assertIsNotNone(page["next_cursor"])
        self.assertEqual([], rest.tombstones)
        self.assertEqual({first_id, third_id}, set(after.tombstones))
        self.assertNotIn(third_id, rest.ids)
        self.assertIn(str(second.pk), [page["items"][0]["id"], *rest.ids])


class MalformedCursorTest(SyncTestCase):
    def token(self, raw: str) -> str:
        return base64.urlsafe_b64encode(raw.encode()).decode()

    def assert_invalid(self, raw: str) -> None:
        response = self.client.get(PHOTOS_URL, {"cursor": self.token(raw)})
        self.assertEqual(400, response.status_code, raw)
        self.assertEqual("invalid_cursor", response.json()["errors"][0]["code"])

    def test_a_naive_time_is_invalid(self):
        self.assert_invalid("2026-01-01T00:00:00|1")
        self.assert_invalid("2|r|2026-01-01T00:00:00||")

    def test_a_time_at_the_edge_of_the_calendar_is_invalid(self):
        self.assert_invalid("2|r|0001-01-01T00:05:00+00:00||")
        self.assert_invalid("0001-01-01T00:05:00+00:00|1")

    def test_a_position_outside_the_calendar_in_utc_is_invalid(self):
        now = timezone.now().isoformat()
        key = "00000000-0000-0000-0000-000000000000"
        self.assert_invalid(f"2|r|{now}|0001-01-01T00:00:00+05:00|")
        self.assert_invalid(f"2|c|{now}|0001-01-01T00:00:00+05:00|{key}")
        self.assert_invalid(f"2|r|{now}|9999-12-31T23:00:00-05:00|")
        self.assert_invalid(f"2|c|{now}|9999-12-31T23:00:00-05:00|{key}")

    def test_an_unknown_kind_or_field_count_is_invalid(self):
        self.assert_invalid("2|x|2026-01-01T00:00:00+00:00||")
        self.assert_invalid("2|r|2026-01-01T00:00:00+00:00|")

    def test_a_key_that_is_not_a_photo_id_is_invalid(self):
        now = timezone.now().isoformat()
        self.assert_invalid(f"2|c|{now}|{now}|not-a-uuid")

    def test_an_anchor_in_the_future_is_gone(self):
        later = (timezone.now() + datetime.timedelta(days=1)).isoformat()

        response = self.client.get(PHOTOS_URL, {"cursor": self.token(f"2|r|{later}||")})

        self.assertEqual(410, response.status_code)


class OldLibraryHorizonTest(SyncTestCase):
    def age(self, days: int) -> None:
        Photo.objects.filter(owner=self.user).update(
            last_modified=timezone.now() - datetime.timedelta(days=days)
        )

    def test_the_seed_of_a_library_untouched_for_91_days_finishes(self):
        photos = create_test_photos(number_of_photos=3, owner=self.user)
        self.age(91)

        seed = self.sync(page_size=1)

        self.assertEqual({str(p.pk) for p in photos}, set(seed.ids))

    def test_a_caught_up_cursor_of_a_quiet_library_stays_valid(self):
        create_test_photo(owner=self.user)
        self.age(91)
        seed = self.sync()

        again = self.sync(seed.cursor)

        self.assertEqual([], again.ids)

    def test_a_cursor_issued_91_days_ago_is_gone(self):
        create_test_photo(owner=self.user)
        issued = timezone.now() - datetime.timedelta(days=91)
        raw = f"2|r|{issued.isoformat()}||"
        token = base64.urlsafe_b64encode(raw.encode()).decode()

        response = self.client.get(PHOTOS_URL, {"cursor": token})

        self.assertEqual(410, response.status_code)


class LegacyCursorTest(SyncTestCase):
    def test_a_legacy_cursor_resumes_after_its_row(self):
        before, after = create_test_photos(number_of_photos=2, owner=self.user)
        then = timezone.now() - datetime.timedelta(days=1)
        self.stamp(before, then)
        self.stamp(after, then + datetime.timedelta(seconds=1))

        resumed = self.sync(legacy_sync_cursor(then, before.pk))

        self.assertEqual([str(after.pk)], resumed.ids)

    def test_a_legacy_cursor_past_the_deletion_log_is_gone(self):
        create_test_photo(owner=self.user)
        old = timezone.now() - datetime.timedelta(days=91)

        response = self.client.get(PHOTOS_URL, {"cursor": legacy_sync_cursor(old, 0)})

        self.assertEqual(410, response.status_code)
