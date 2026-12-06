from unittest import mock

from django.db.models import QuerySet
from django.test import TestCase
from rest_framework.test import APIClient

from api.duplicates import detection
from api.models import Photo, PhotoStack
from api.models.duplicate import Duplicate, KeptPhotoInTrashError
from api.models.photo import trash_photos
from api.tests.utils import create_test_duplicate, create_test_photo, create_test_user


class ResolveKeepsACopyTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.p, self.q, self.r = sorted(
            (create_test_photo(owner=self.user) for _ in range(3)),
            key=lambda photo: photo.pk,
        )
        self.exact = create_test_duplicate(
            owner=self.user, duplicate_type=Duplicate.DuplicateType.EXACT_COPY
        )
        self.exact.photos.add(self.p, self.q)
        self.visual = create_test_duplicate(
            owner=self.user, duplicate_type=Duplicate.DuplicateType.VISUAL_DUPLICATE
        )
        self.visual.photos.add(self.p, self.q, self.r)

    def _resolve(self, group: Duplicate, keep: Photo):
        return self.client.post(
            f"/api/duplicates/{group.id}/resolve/",
            {"keep_photo_id": str(keep.pk)},
            format="json",
        )

    def _live(self) -> set[object]:
        photos = Photo.objects.filter(pk__in=[self.p.pk, self.q.pk, self.r.pk])
        return set(photos.filter(in_trashcan=False).values_list("pk", flat=True))

    def test_keeping_a_photo_the_other_group_trashed_is_refused(self) -> None:
        self.assertEqual(self._resolve(self.exact, self.p).status_code, 200)

        response = self._resolve(self.visual, self.q)

        self.assertEqual(response.status_code, 409, response.content)
        self.assertEqual(response.json()["errors"][0]["code"], "kept_photo_in_trash")
        self.assertEqual(self._live(), {self.p.pk, self.r.pk})
        self.visual.refresh_from_db()
        self.assertEqual(self.visual.review_status, Duplicate.ReviewStatus.PENDING)
        self.assertFalse(self.visual.trashed_photos.exists())

    def test_a_kept_photo_trashed_after_the_request_read_it_is_refused(self) -> None:
        kept = Photo.objects.get(pk=self.q.pk)
        self.exact.resolve(Photo.objects.get(pk=self.p.pk))

        with self.assertRaises(KeptPhotoInTrashError):
            Duplicate.objects.get(pk=self.visual.pk).resolve(kept)

        self.assertEqual(self._live(), {self.p.pk, self.r.pk})

    def test_resolving_again_may_keep_a_photo_the_group_itself_trashed(self) -> None:
        self.assertEqual(self._resolve(self.exact, self.p).status_code, 200)

        response = self._resolve(self.exact, self.q)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self._live(), {self.q.pk, self.r.pk})

    def test_keeping_by_hash_keeps_the_copy_out_of_the_trash(self) -> None:
        Photo.objects.filter(pk=self.q.pk).update(image_hash=self.p.image_hash)
        self.assertEqual(self._resolve(self.exact, self.q).status_code, 200)

        response = self.client.post(
            f"/api/duplicates/{self.visual.id}/resolve/",
            {"keep_photo_hash": self.p.image_hash},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.visual.refresh_from_db()
        self.assertEqual(self.visual.kept_photo_id, self.q.pk)
        self.assertEqual(self._live(), {self.q.pk})

    def test_keeping_by_hash_refuses_when_every_copy_is_in_the_trash(self) -> None:
        Photo.objects.filter(pk=self.q.pk).update(image_hash=self.p.image_hash)
        trash_photos(Photo.objects.filter(pk__in=[self.p.pk, self.q.pk]))

        response = self.client.post(
            f"/api/duplicates/{self.visual.id}/resolve/",
            {"keep_photo_hash": self.p.image_hash},
            format="json",
        )

        self.assertEqual(response.status_code, 409, response.content)
        self.assertEqual(self._live(), {self.r.pk})

    def test_resolve_locks_the_photos_before_the_group(self) -> None:
        real_lock = QuerySet.select_for_update
        locked: list[type] = []

        def record(queryset, *args, **kwargs):
            locked.append(queryset.model)
            return real_lock(queryset, *args, **kwargs)

        with mock.patch.object(QuerySet, "select_for_update", record):
            self.exact.resolve(self.p)

        self.assertEqual(list(dict.fromkeys(locked)), [Photo, PhotoStack, Duplicate])


class DuplicateDetailTrashTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.p, self.q, self.r = sorted(
            (create_test_photo(owner=self.user) for _ in range(3)),
            key=lambda photo: photo.pk,
        )
        self.visual = create_test_duplicate(
            owner=self.user, duplicate_type=Duplicate.DuplicateType.VISUAL_DUPLICATE
        )
        self.visual.photos.add(self.p, self.q, self.r)

    def _detail(self) -> dict[str, object]:
        response = self.client.get(f"/api/duplicates/{self.visual.id}/")
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_a_photo_trashed_elsewhere_is_not_shown_or_suggested(self) -> None:
        trash_photos(Photo.objects.filter(pk=self.q.pk))

        detail = self._detail()

        shown = [photo["id"] for photo in detail["photos"]]
        self.assertNotIn(str(self.q.pk), shown)
        self.assertEqual(detail["photo_count"], 2)
        self.assertNotEqual(detail["suggested_photo_hash"], self.q.image_hash)

    def test_the_list_and_the_detail_count_the_same_photos(self) -> None:
        s = create_test_photo(owner=self.user)
        self.visual.photos.add(s)
        self.visual.resolve(self.p)
        trash_photos(Photo.objects.filter(pk=s.pk))
        Duplicate.trashed_photos.through.objects.filter(photo_id=s.pk).delete()
        Photo.objects.filter(pk=self.r.pk).update(removed=True, in_trashcan=False)

        detail = self._detail()
        listed = self.client.get("/api/duplicates/").json()["results"]

        self.assertEqual(detail["photo_count"], 2)
        self.assertEqual(len(detail["photos"]), 2)
        [row] = [row for row in listed if row["id"] == str(self.visual.id)]
        self.assertEqual(row["photo_count"], 2)

    def test_the_list_hides_a_group_with_one_photo_left_to_show(self) -> None:
        trash_photos(Photo.objects.filter(pk__in=[self.p.pk, self.q.pk]))

        listed = self.client.get("/api/duplicates/").json()["results"]

        self.assertEqual(self._detail()["photo_count"], 1)
        self.assertNotIn(str(self.visual.id), [row["id"] for row in listed])

    def test_the_photos_its_own_resolution_trashed_are_shown(self) -> None:
        self.visual.resolve(self.p)

        detail = self._detail()

        self.assertEqual(len(detail["photos"]), 3)

    def test_the_suggestion_is_never_a_trashed_photo(self) -> None:
        trash_photos(Photo.objects.filter(pk__in=[self.p.pk, self.q.pk]))

        self.assertEqual(self.visual.auto_select_best_photo(), self.r)

        trash_photos(Photo.objects.filter(pk=self.r.pk))

        self.assertIsNone(self.visual.auto_select_best_photo())


class ClearPendingTest(TestCase):
    def test_a_group_resolved_before_the_lock_is_kept(self) -> None:
        user = create_test_user()
        p, q = (create_test_photo(owner=user) for _ in range(2))
        resolved = create_test_duplicate(owner=user)
        resolved.photos.add(p, q)
        pending = create_test_duplicate(owner=user)
        pending.photos.add(create_test_photo(owner=user), create_test_photo(owner=user))
        real_lock = QuerySet.select_for_update
        resolved_once: list[bool] = []

        def resolve_then_lock(queryset, *args, **kwargs):
            if queryset.model is Duplicate and not resolved_once:
                resolved_once.append(True)
                Duplicate.objects.get(pk=resolved.pk).resolve(p)
            return real_lock(queryset, *args, **kwargs)

        with mock.patch.object(QuerySet, "select_for_update", resolve_then_lock):
            detection._clear_pending(user)

        self.assertTrue(Duplicate.objects.filter(pk=resolved.pk).exists())
        self.assertFalse(Duplicate.objects.filter(pk=pending.pk).exists())
        self.assertEqual(
            list(Duplicate.objects.get(pk=resolved.pk).trashed_photos.all()), [q]
        )
        self.assertTrue(resolved_once)
