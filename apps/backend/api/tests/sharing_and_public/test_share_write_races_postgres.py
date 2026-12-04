import datetime
import os
import shutil
import tempfile
import time
from unittest import mock

from django.db import connection, transaction
from django.db.models.query import QuerySet
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api import sync_signals
from api.accounts import deletion
from api.albums import members
from api.faces import people, person_shares
from api.faces.merge import merge_people
from api.jobs.queue import lock_all_starts
from api.models import (
    AlbumRole,
    AlbumUserMember,
    LibraryShare,
    LongRunningJob,
    Person,
    PersonShare,
    PersonSharePhoto,
    PhotoShare,
    User,
)
from api.photos.row_locks import lock_photos
from api.sharing import copies
from api.tests.derived_race_threads import (
    HOLDER,
    WAIT_SECONDS,
    WAITER,
    HeldRace,
    backend_pid,
    blockers_of,
)
from api.tests.utils import (
    create_test_album_user,
    create_test_face,
    create_test_file,
    create_test_library_share,
    create_test_person,
    create_test_photo,
    create_test_user,
)
from api.views import scan_triggers


class ShareWriteRacesPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections and row locks need PostgreSQL")
        self.owner = create_test_user()
        self.friend = create_test_user()
        self.race = HeldRace()

    def held(self, work):
        def run():
            with transaction.atomic():
                answer = work()
                self.race.hold_once()
            return answer

        return run

    def test_an_album_shared_twice_at_once_takes_the_second_role(self):
        album = create_test_album_user(owner=self.owner)

        def share_as(role):
            return lambda: members.set_member_role(album, self.friend, role)

        self.race.run(
            self.held(share_as(AlbumRole.VIEWER)), share_as(AlbumRole.CONTRIBUTOR)
        )

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder": 0, "waiter": 0}, self.race.answers)
        member = AlbumUserMember.objects.get(albumuser=album)
        self.assertEqual(AlbumRole.CONTRIBUTOR, member.role)

    def test_a_library_shared_twice_at_once_is_a_conflict(self):
        def start():
            client = APIClient(raise_request_exception=False)
            client.force_authenticate(user=self.owner)
            body = {"recipient_id": self.friend.pk}
            return client.post("/api/library-shares/", body, format="json").status_code

        self.race.run(self.held(start), start)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder": 201, "waiter": 409}, self.race.answers)

    def test_the_last_list_of_a_person_shared_twice_at_once_wins(self):
        person = create_test_person(cluster_owner=self.owner)
        kept = create_test_user()

        def share_with(user):
            fresh = person_shares.owned_person(self.owner, person.pk)
            return lambda: person_shares.set_recipients(fresh, [user.pk], {})

        self.race.run(self.held(share_with(self.friend)), share_with(kept))

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        recipients = PersonShare.objects.filter(person=person)
        self.assertEqual(
            [kept.pk], list(recipients.values_list("recipient_id", flat=True))
        )

    def pause_before(self, module, name):
        real = getattr(module, name)

        def pause(*args):
            self.race.hold_once()
            return real(*args)

        paused = mock.patch.object(module, name, pause)
        paused.start()
        self.addCleanup(paused.stop)

    def assert_both_finished(self):
        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)

    def delete_the_owner(self):
        User.objects.get(pk=self.owner.pk).delete()

    def share_request(self, method, *body):
        photo = create_test_photo(owner=self.owner)
        photo.shared_to.add(self.friend)
        share = create_test_library_share(
            owner=self.owner, recipient=self.friend, share_location=True
        )
        self.pause_before(sync_signals, "_resend_redacted_photos")

        def send():
            client = APIClient()
            client.force_authenticate(user=self.owner)
            path = f"/api/library-shares/{share.pk}/"
            return getattr(client, method)(path, *body, format="json").status_code

        return send

    def test_a_switch_of_a_share_while_the_owner_is_deleted(self):
        turn_off = self.share_request("patch", {"share_location": False})

        self.race.run(turn_off, self.delete_the_owner)

        self.assert_both_finished()
        self.assertEqual(200, self.race.answers["holder"])
        self.assertFalse(LibraryShare.objects.exists())

    def test_a_share_ended_while_the_owner_is_deleted(self):
        self.race.run(self.share_request("delete"), self.delete_the_owner)

        self.assert_both_finished()
        self.assertEqual(204, self.race.answers["holder"])

    def test_a_share_switched_while_the_recipient_is_deleted(self):
        turn_off = self.share_request("patch", {"share_location": False})

        self.race.run(turn_off, User.objects.get(pk=self.friend.pk).delete)

        self.assert_both_finished()
        self.assertFalse(LibraryShare.objects.exists())

    def scan_files_request(self):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, True)
        User.objects.filter(pk=self.owner.pk).update(scan_directory=folder)
        paths = [os.path.join(folder, name) for name in ("kept.jpg", "gone.jpg")]
        for path in paths:
            file = create_test_file(path, self.owner, path.encode())
            photo = create_test_photo(owner=self.owner, main_file=file)
            photo.files.add(file)
            photo.shared_to.add(self.friend)
        os.remove(paths[1])

        def send():
            client = APIClient()
            client.force_authenticate(user=User.objects.get(pk=self.owner.pk))
            body = {"paths": paths[:1], "removed_paths": paths[1:]}
            return client.post("/api/scan-files/", body, format="json").status_code

        return send

    def test_a_share_is_changed_while_files_are_reported_removed(self):
        for method, body in (("patch", [{"share_location": False}]), ("delete", [])):
            with self.subTest(method=method):
                LongRunningJob.objects.all().delete()
                self.race = HeldRace()
                report = self.scan_files_request()

                self.race.run(self.share_request(method, *body), report)

                self.assert_both_finished()
                self.assertEqual(200, self.race.answers["waiter"])
                LibraryShare.objects.all().delete()

    def test_files_are_reported_removed_while_the_owner_is_deleted(self):
        report = self.scan_files_request()
        self.pause_before(scan_triggers, "_scan_kept_files")
        admin = create_test_user(is_admin=True)

        def delete_the_owner():
            client = APIClient()
            client.force_authenticate(user=admin)
            return client.delete(f"/api/delete/user/{self.owner.pk}/").status_code

        self.race.run(report, delete_the_owner)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder": 200, "waiter": 204}, self.race.answers)

    def test_a_person_shared_while_the_owner_is_deleted(self):
        person = create_test_person(cluster_owner=self.owner)
        self.pause_before(person_shares, "_approve_all_labelled")

        def share():
            person_shares.set_recipients(person, [self.friend.pk], {})

        self.race.run(share, self.delete_the_owner)

        self.assert_both_finished()
        self.assertFalse(User.objects.filter(pk=self.owner.pk).exists())

    def shared_person(self):
        person = create_test_person(name="Sam", cluster_owner=self.owner)
        create_test_face(photo=create_test_photo(owner=self.owner), person=person)
        person_shares.set_recipients(person, [self.friend.pk], {})
        return person

    def share_with_someone_else(self, person):
        recipient = create_test_user()

        def share():
            client = APIClient()
            client.force_authenticate(user=self.owner)
            body = {"recipient_ids": [recipient.pk], "share_location": True}
            path = f"/api/persons/{person.pk}/sharing/"
            return client.put(path, body, format="json").status_code

        return share

    def pause_before_the_new_recipients(self):
        real = QuerySet.bulk_create

        def pause(queryset, *args, **kwargs):
            if queryset.model is PersonShare:
                self.race.hold_once()
            return real(queryset, *args, **kwargs)

        paused = mock.patch.object(QuerySet, "bulk_create", pause)
        paused.start()
        self.addCleanup(paused.stop)

    def removals_of(self, person):
        other = create_test_person(name="Samuel", cluster_owner=self.owner)
        return {
            "delete": lambda: people.delete_people(Person.objects.filter(pk=person.pk)),
            "merge": lambda: merge_people(self.owner, person, other),
        }

    def test_a_person_is_shared_while_they_are_deleted_or_merged(self):
        self.pause_before_the_new_recipients()
        for name in ("delete", "merge"):
            with self.subTest(name):
                self.race = HeldRace()
                person = self.shared_person()

                self.race.run(
                    self.share_with_someone_else(person),
                    self.removals_of(person)[name],
                )

                self.assert_both_finished()
                self.assertEqual(200, self.race.answers["holder"])
                self.assertFalse(Person.objects.filter(pk=person.pk).exists())
                Person.objects.all().delete()

    def test_a_person_deleted_or_merged_meanwhile_cannot_be_shared(self):
        self.pause_before(people, "lock_faces")
        for name in ("delete", "merge"):
            with self.subTest(name):
                self.race = HeldRace()
                person = self.shared_person()

                self.race.run(
                    self.removals_of(person)[name],
                    self.share_with_someone_else(person),
                )

                self.assert_both_finished()
                self.assertEqual(404, self.race.answers["waiter"])
                Person.objects.all().delete()

    def test_a_person_is_shared_while_a_photo_of_them_is_replaced(self):
        person = create_test_person(cluster_owner=self.owner)
        photo = create_test_photo(owner=self.owner)
        create_test_face(photo=photo, person=person)

        def rekey():
            with transaction.atomic():
                lock_photos([photo.pk])
                self.race.hold_once()
                people.lock_people_and_faces([photo.pk])

        self.race.run(rekey, self.share_with_someone_else(person))

        self.assert_both_finished()
        approved = PersonSharePhoto.objects.filter(person=person)
        self.assertEqual([photo.pk], list(approved.values_list("photo_id", flat=True)))

    def wait_until(self, done):
        deadline = time.monotonic() + WAIT_SECONDS
        while not done() and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertTrue(done())

    def test_people_are_deleted_while_the_owner_is_deleted(self):
        first, second = (create_test_person(cluster_owner=self.owner) for _ in range(2))
        Person.objects.filter(pk=first.pk).update(face_count=1)
        race = self.race
        with transaction.atomic():
            Person.objects.filter(pk=second.pk).lock_for_update()
            here = backend_pid()
            threads = [race._start(HOLDER, self.delete_the_owner)]
            self.wait_until(lambda: here in blockers_of(race.pids[HOLDER]))
            both = Person.objects.filter(pk__in=[first.pk, second.pk])
            threads.append(race._start(WAITER, lambda: people.delete_people(both)))
            self.wait_until(lambda: blockers_of(race.pids[WAITER]))
        for thread in threads:
            thread.join(WAIT_SECONDS)

        self.assertEqual({"holder", "waiter"}, race.finished)
        self.assertFalse(Person.objects.exists())

    def test_a_person_shared_with_an_older_account_while_jobs_start(self):
        older, owner = self.owner, self.friend
        self.assertLess(older.pk, owner.pk)
        person = create_test_person(cluster_owner=owner)
        self.pause_before(person_shares, "_approve_all_labelled")

        def share():
            person_shares.set_recipients(person, [older.pk], {})

        def start_for_everyone():
            with transaction.atomic():
                lock_all_starts()

        self.race.run(share, start_for_everyone)

        self.assert_both_finished()
        self.assertEqual(
            [older.pk], list(person.shares.values_list("recipient", flat=True))
        )

    def test_two_copies_at_the_start_of_an_hour_are_both_counted(self):
        share = create_test_library_share(owner=self.owner, recipient=self.friend)
        an_hour_ago = copies._hour() - datetime.timedelta(hours=1)
        LibraryShare.objects.filter(pk=share.pk).update(
            copies_hour=an_hour_ago, copies_made=copies.COPIES_PER_HOUR
        )

        def count():
            return copies._allow_new_copy(self.owner.pk, self.friend.pk)

        self.race.run(self.held(count), count)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder": True, "waiter": True}, self.race.answers)
        share.refresh_from_db()
        self.assertEqual(2, share.copies_made)

    def test_the_count_of_two_copies_at_once_stays_within_the_bound(self):
        with mock.patch.object(copies, "COPIES_PER_HOUR", 1):
            copies.allow_album_copy(create_test_user().pk)

            def count():
                return copies.allow_album_copy(self.friend.pk)

            self.race.run(self.held(count), count)

        self.assertEqual({"holder": True, "waiter": False}, self.race.answers)

    def test_a_link_turned_on_while_the_account_is_deleted_goes_off_too(self):
        photo = create_test_photo(owner=self.owner)
        self.pause_before(deletion, "_lock_library")

        def turn_on():
            client = APIClient()
            client.force_authenticate(user=self.owner)
            body = {"photo_id": str(photo.pk), "action": "enable"}
            return client.post("/api/photo/share/", body, format="json").status_code

        self.race.run(User.objects.get(pk=self.owner.pk).delete, turn_on)

        self.assertEqual(200, self.race.answers["waiter"])
        link = PhotoShare.objects.get(photo=photo)
        self.assertEqual("deleted", link.photo.owner.username)
        self.assertFalse(link.enabled)
        self.assertIsNone(link.slug)
