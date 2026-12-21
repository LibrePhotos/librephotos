from collections.abc import Iterator

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import URLPattern, URLResolver, get_resolver

from api.faces.name_matching import match_shared_names, request_name_matching
from api.models import Face, NameSuggestion, PersonGroup
from api.tests.utils import create_test_name_suggestion, create_test_shared_person

from .test_name_suggestions_api import URL, NameSuggestionCase

NAME = "Gerda Quastenflosser"
NAMES_IT = {"/api/faces/name-suggestions/"}


def plain_paths(patterns: list, prefix: str = "/") -> Iterator[str]:
    for entry in patterns:
        route = str(entry.pattern).strip("^").replace("/?$", "/").rstrip("$")
        route = route.replace(r"\Z", "")
        if isinstance(entry, URLResolver):
            yield from plain_paths(entry.url_patterns, prefix + route)
        elif isinstance(entry, URLPattern) and not set(route) & set("<(\\[?"):
            yield prefix + route


class NameShareLeaksTest(NameSuggestionCase):
    def setUp(self) -> None:
        super().setUp()
        self.gerda.name = NAME
        self.gerda.save()
        self.unmatched = create_test_shared_person(self.anna, "Zacharias Nobody")
        self.group = PersonGroup.objects.create(owner=self.anna, name="Secret circle")
        self.gerda.groups.add(self.group)
        self.face = self.suggested()
        for _ in range(2):
            self.own_face()
        owned = Face.objects.owned_by(self.anna)
        self.secrets = [
            "Zacharias",
            "Secret circle",
            *(str(pk) for pk in owned.values_list("photo_id", flat=True)),
            *owned.values_list("photo__image_hash", flat=True),
        ]

    def bodies(self) -> Iterator[tuple[str, str]]:
        own = [
            f"/api/photos/{self.face.photo_id}/",
            f"/api/faces/?suggested_name={self.gerda.pk}&min_confidence=0.7",
            "/api/faces/?person=0&inferred=true&shared_names=true",
            "/api/faces/incomplete/?inferred=true&shared_names=true",
            "/api/persons/?visibility=all",
        ]
        paths = sorted(set(plain_paths(get_resolver().url_patterns)))
        self.assertGreater(len(paths), 100)
        self.assertLess(NAMES_IT, set(paths))
        for path in (path for path in paths if path.startswith("/api/")):
            response = self.client_ben.get(path)
            yield path, self.text_of(response)
        for path in own:
            response = self.client_ben.get(path)
            self.assertEqual(200, response.status_code, path)
            yield path, self.text_of(response)

    def text_of(self, response) -> str:
        chunks = response.streaming_content if response.streaming else None
        content = b"".join(chunks) if chunks is not None else response.content
        return content.decode(errors="replace")

    def test_no_other_endpoint_names_or_shows_the_owners_people(self):
        for path, body in self.bodies():
            with self.subTest(path):
                self.assertEqual(path in NAMES_IT, NAME in body)
                for secret in self.secrets:
                    self.assertNotIn(secret, body)

    def test_the_owners_people_are_not_there_for_the_recipient(self):
        pk = self.gerda.pk
        for path in (f"/api/persons/{pk}/", f"/api/persons/{pk}/sharing/"):
            self.assertEqual(404, self.client_ben.get(path).status_code, path)
        self.assertEqual([], self.ids(self.faces(person=pk)))

    def test_every_name_that_is_not_suggested_gets_the_same_answer(self):
        hidden = create_test_shared_person(self.anna, "Hidden", hidden=True)
        create_test_name_suggestion(self.own_face(), hidden)
        few = create_test_shared_person(self.anna, "Few", faces=2)
        ids = [self.unmatched.pk, hidden.pk, few.pk, 987654321]
        face_ids = [self.face.pk]

        for action in ("accept", "reject", "restore"):
            answers = [
                self.client_ben.post(
                    f"{URL}{pk}/{action}/",
                    {"face_ids": face_ids, "name": "x"},
                    format="json",
                )
                for pk in ids
            ]
            self.assertEqual({404}, {answer.status_code for answer in answers})
            self.assertEqual(1, len({answer.content for answer in answers}), action)
        lists = [self.faces(suggested_name=pk) for pk in ids]
        self.assertEqual({404}, {answer.status_code for answer in lists})
        self.assertEqual(1, len({answer.content for answer in lists}))

    def test_the_logs_carry_no_name(self):
        with self.assertLogs("api", "DEBUG") as logs:
            request_name_matching([self.ben.pk])
            create_test_name_suggestion(self.own_face(), self.gerda)
            self.assertEqual(200, self.answer("accept").status_code)
            match_shared_names(self.ben.pk)
        self.assertNotIn("Gerda", "\n".join(logs.output))

    def test_the_lists_ask_the_same_number_of_queries_for_any_number(self):
        def queries() -> int:
            with CaptureQueriesContext(
                connection,
            ) as asked:
                self.names()
                self.faces(suggested_name=self.gerda.pk)
                self.faces(person=0, inferred="true")
                flags = {"inferred": "true", "shared_names": "true"}
                self.client_ben.get("/api/faces/incomplete/", flags)
                self.client_ben.get("/api/faces/review-count/", flags)
            return len(asked)

        few = queries()
        for number in range(4):
            person = create_test_shared_person(self.anna, f"Cousin {number}")
            for _ in range(3):
                self.suggested(person)
        self.suggested()
        self.assertEqual(14, NameSuggestion.objects.count())

        self.assertEqual(few, queries())
