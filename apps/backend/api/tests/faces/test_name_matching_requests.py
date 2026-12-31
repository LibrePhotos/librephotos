import uuid

from rest_framework.test import APIClient

from api.faces.classify import train_faces
from api.faces.groups import delete_person_group, set_person_groups
from api.faces.hidden_people import set_people_hidden
from api.faces.merge import merge_people
from api.faces.name_answers import NotSuggestedError, restore_name
from api.faces.name_matching import (
    match_after_naming,
    match_after_new_faces,
    match_shared_names,
    request_name_matching,
)
from api.faces.shared_names import SuggestionView, suggested_face_ids
from api.jobs.upload_followups import FOLLOWUP_STEPS, FollowupRun, match_names_of_others
from api.models import (
    NameAcceptance,
    NameMatching,
    NameRejection,
    NameShare,
    NameSuggestion,
    PersonGroup,
    User,
)
from api.models.task_queue import RUNNING, QueuedTask
from api.tests.utils import (
    create_test_name_rejection,
    create_test_name_share,
    create_test_name_suggestion,
    create_test_person,
    create_test_person_group,
    create_test_user,
)

from .test_name_matching import NameMatchingCase, axis

URL = "/api/name-shares/"


class NameMatchingRequestCase(NameMatchingCase):
    def client_of(self, user: User) -> APIClient:
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def tasks(self):
        return QueuedTask.objects.filter(func__endswith="match_shared_names")

    def asked(self, user: User | None = None) -> bool:
        tasks = self.tasks().filter(args=[(user or self.ben).pk])
        self.assertLessEqual(tasks.count(), 1)
        asked = tasks.exists()
        self.tasks().delete()
        return asked


class NameMatchingRequestTest(NameMatchingRequestCase):
    def test_a_change_of_who_is_shared_asks_for_matching(self):
        person = create_test_person(cluster_owner=self.anna)
        other = create_test_person(cluster_owner=self.anna)
        shared, private = (create_test_person_group(self.anna) for _ in range(2))
        self.share.everyone = False
        self.share.save()
        self.share.groups.set([shared])

        set_person_groups(person, [private])
        self.assertFalse(self.asked())
        set_person_groups(person, [private, shared])
        self.assertTrue(self.asked())
        set_person_groups(person, [private, shared])
        self.assertFalse(self.asked())
        set_people_hidden(self.anna, [person.pk], True)
        self.assertTrue(self.asked())
        set_people_hidden(self.anna, [person.pk], True)
        self.assertFalse(self.asked())
        merge_people(self.anna, person, other)
        self.assertTrue(self.asked())
        delete_person_group(private)
        self.assertFalse(self.asked())
        delete_person_group(shared)
        self.assertTrue(self.asked())
        self.assertFalse(PersonGroup.objects.exists())

    def test_deleting_a_person_asks_for_matching(self):
        person = create_test_person(cluster_owner=self.anna)
        client = APIClient()
        client.force_authenticate(user=self.anna)

        response = client.delete(f"/api/persons/{person.pk}/")

        self.assertEqual(204, response.status_code)
        self.assertTrue(self.asked())

    def test_taking_back_a_no_asks_for_matching(self):
        person = self.named(self.anna, "Gerda", axis(0))
        face = self.face(self.ben, axis(0))
        create_test_name_rejection(face, person)
        view = SuggestionView("clustering", 0.7)
        with self.assertRaises(NotSuggestedError):
            restore_name(self.ben, person.pk, [999999])
        self.assertFalse(self.asked())

        restore_name(self.ben, person.pk, [face.pk])

        self.assertTrue(self.asked())
        self.assertEqual([], suggested_face_ids(self.ben, person.pk, view))
        self.assertEqual({face.pk: person.pk}, self.match())

    def test_training_of_either_side_asks_for_matching(self):
        match_after_new_faces(create_test_user())
        self.assertFalse(self.asked())
        match_after_new_faces(self.ben)
        self.assertTrue(self.asked())
        match_after_new_faces(self.anna)
        self.assertTrue(self.asked())
        self.assertFalse(self.asked(self.anna))

    def test_a_finished_training_job_asks_for_matching(self):
        for user in (self.anna, self.ben):
            self.assertTrue(train_faces(user, uuid.uuid4()))
            self.assertTrue(self.asked())

    def test_showing_a_hidden_person_asks_for_matching(self):
        person = self.named(self.anna, "Gerda", axis(0), faces=1)
        client = self.client_of(self.anna)
        for hidden, asks in (
            (False, False),
            (True, True),
            (True, False),
            (False, True),
        ):
            response = client.patch(
                f"/api/persons/{person.pk}/", {"hidden": hidden}, format="json"
            )
            self.assertEqual(200, response.status_code, response.content)
            self.assertEqual(asks, self.asked(), hidden)

    def test_naming_one_by_one_costs_one_run(self):
        client = self.client_of(self.anna)
        for _ in range(4):
            face = self.face(self.anna, axis(0))
            with self.captureOnCommitCallbacks(execute=True):
                response = client.post(
                    "/api/labelfaces",
                    {"face_ids": [face.pk], "person_name": "Gerda"},
                    format="json",
                )
            self.assertEqual(200, response.status_code, response.content)

        self.assertEqual(1, self.tasks().count())
        self.assertFalse(NameMatching.objects.exists(), "a running match goes on")

    def test_a_change_while_a_matching_runs_asks_for_another(self):
        for ask in (
            lambda: request_name_matching([self.ben.pk]),
            lambda: match_after_naming(self.anna),
        ):
            self.tasks().delete()
            request_name_matching([self.ben.pk])
            self.tasks().update(status=RUNNING)

            ask()
            ask()

            self.assertEqual(1, self.tasks().exclude(status=RUNNING).count())

    def test_an_urgent_request_does_not_wait_for_the_naming(self):
        match_after_naming(self.anna)
        request_name_matching([self.ben.pk])
        match_after_naming(self.anna)

        first, second = self.tasks().order_by("run_after")
        self.assertLess(first.run_after, second.run_after)

    def test_new_photos_of_either_side_ask_for_matching(self):
        self.assertIn(match_names_of_others, FOLLOWUP_STEPS)
        for user in (self.ben, self.anna):
            run = FollowupRun(user=user, photos_added=True, heartbeat=lambda: None)
            match_names_of_others(run)
            self.assertTrue(self.asked())
            run.photos_added = False
            match_names_of_others(run)
            self.assertFalse(self.asked())

    def test_users_without_a_share_pay_one_query(self):
        stranger = create_test_user()
        for ask in (match_after_naming, match_after_new_faces):
            with self.assertNumQueries(1):
                ask(stranger)

    def test_a_merge_keeps_the_suggestion_and_the_no(self):
        source, target = (create_test_person(cluster_owner=self.anna) for _ in range(2))
        asked, refused = (self.face(self.ben, axis(0)) for _ in range(2))
        create_test_name_suggestion(asked, source)
        create_test_name_rejection(refused, source)
        create_test_name_rejection(refused, target)

        merge_people(self.anna, source, target)

        self.assertEqual(target, NameSuggestion.objects.get().source_person)
        self.assertEqual(target, NameRejection.objects.get().source_person)

    def test_a_deleted_account_leaves_nothing(self):
        for gone in ("anna", "ben"):
            with self.subTest(gone=gone):
                self.setUp()
                person = create_test_person(cluster_owner=self.anna)
                face = self.face(self.ben, axis(0))
                create_test_name_suggestion(face, person)
                create_test_name_rejection(face, person)
                own = create_test_person(cluster_owner=self.ben)
                NameAcceptance.objects.create(
                    face=face, source_person=person, person=own
                )
                getattr(self, gone).delete()
                self.assertFalse(NameAcceptance.objects.exists())
                self.assertFalse(NameSuggestion.objects.exists())
                self.assertFalse(NameRejection.objects.exists())


class NameShareStoryTest(NameMatchingRequestCase):
    def setUp(self) -> None:
        super().setUp()
        NameShare.objects.all().delete()
        self.gerda = self.named(self.anna, "Gerda", axis(0))
        self.heinz = self.named(self.anna, "Heinz", axis(1))
        self.face(self.ben, axis(0))
        self.face(self.ben, axis(1))

    def names_after_the_queue(self) -> list[str]:
        for task in self.tasks():
            match_shared_names(*task.args)
        self.tasks().delete()
        rows = NameSuggestion.objects.owned_by(self.ben).order_by("source_person__name")
        return list(rows.values_list("source_person__name", flat=True))

    def test_the_queue_follows_the_share(self):
        anna = self.client_of(self.anna)
        body = {"recipient_id": self.ben.pk, "everyone": True}
        share = anna.post(URL, body, format="json").json()
        self.assertEqual(["Gerda", "Heinz"], self.names_after_the_queue())

        family = create_test_person_group(self.anna)
        family.persons.add(self.gerda)
        path = f"{URL}{share['id']}/"
        for _ in range(3):
            response = anna.patch(path, {"group_ids": [family.pk]}, format="json")
            self.assertEqual(200, response.status_code, response.content)
            self.assertLessEqual(self.tasks().count(), 1)
        self.assertEqual(["Gerda"], self.names_after_the_queue())
        requests = NameMatching.objects.get(user=self.ben).requests
        anna.patch(path, {"group_ids": [family.pk]}, format="json")
        self.assertFalse(self.tasks().exists())
        self.assertEqual(requests, NameMatching.objects.get(user=self.ben).requests)

        anna.delete(path)
        self.assertEqual([], self.names_after_the_queue())

    def test_the_change_of_one_sharer_keeps_the_names_of_another(self):
        create_test_name_share(self.anna, self.ben)
        carla = create_test_user()
        share = create_test_name_share(carla, self.ben)
        request_name_matching([self.ben.pk])
        for _ in range(5):
            self.client_of(carla).patch(
                f"{URL}{share.pk}/", {"everyone": True}, format="json"
            )
        self.assertEqual(1, NameMatching.objects.get(user=self.ben).requests)
        self.assertEqual(["Gerda", "Heinz"], self.names_after_the_queue())
