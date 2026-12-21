from unittest.mock import patch

from django.db import IntegrityError
from django.test import TestCase

from api.metadata.photo_reader import EXIF_VALUE_NAMES, extract_exif_data
from api.models import Tag
from api.tests.utils import create_test_photo, create_test_tag, create_test_user


class HierarchicalKeywordImportTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)

    def _scan(self, **named_values: object) -> None:
        values = [named_values.get(name) for name in EXIF_VALUE_NAMES]
        with patch("api.metadata.photo_reader.get_metadata", return_value=values):
            extract_exif_data(self.photo, commit=True)

    def _tree(self) -> dict[str, str | None]:
        return {
            tag.name: tag.parent.name if tag.parent else None
            for tag in Tag.objects.owned_by(self.user).select_related("parent")
        }

    def test_a_path_creates_the_chain_and_links_the_leaf(self) -> None:
        self._scan(hierarchical_subject=["Travel|Italy|Rome", "Travel| |Spain"])

        self.assertEqual(
            {"Travel": None, "Italy": "Travel", "Rome": "Italy", "Spain": "Travel"},
            self._tree(),
        )
        self.assertEqual(
            ["Rome", "Spain"],
            sorted(self.photo.tags.values_list("name", flat=True)),
        )

    def test_an_existing_leaf_creates_nothing(self) -> None:
        create_test_tag(name="Rome", owner=self.user)

        self._scan(hierarchical_subject="Travel|Italy|Rome")

        self.assertEqual({"Rome": None}, self._tree())

    def test_only_the_names_after_the_last_existing_one_are_created(self) -> None:
        travel = create_test_tag(name="Travel", owner=self.user)
        create_test_tag(name="Italy", owner=self.user, parent=travel)

        self._scan(hierarchical_subject=["Travel|Italy|Milan", "Travel|France|Paris"])

        self.assertEqual(
            {
                "Travel": None,
                "Italy": "Travel",
                "Milan": "Italy",
                "France": "Travel",
                "Paris": "France",
            },
            self._tree(),
        )

    def test_an_existing_tag_is_not_moved(self) -> None:
        create_test_tag(name="Italy", owner=self.user)
        create_test_tag(name="Places", owner=self.user)

        self._scan(hierarchical_subject="Travel|Italy|Rome")

        self.assertEqual(
            {"Places": None, "Italy": None, "Rome": "Italy"},
            self._tree(),
        )

    def test_a_failed_chain_still_links_the_keyword(self) -> None:
        with patch(
            "api.models.tag._create_missing_tail",
            side_effect=IntegrityError("parent gone"),
        ):
            self._scan(hierarchical_subject="Travel|Italy")

        self.assertEqual({"Italy": None}, self._tree())
        self.assertEqual(
            ["Italy"], list(self.photo.tags.values_list("name", flat=True))
        )

    def test_a_flat_keyword_is_never_split(self) -> None:
        self._scan(xmp_subject=["Travel|Italy"])

        self.assertEqual({"Travel|Italy": None}, self._tree())

    def test_a_known_keyword_does_not_bring_its_path_back(self) -> None:
        self._scan(hierarchical_subject="Travel|Italy")
        Tag.objects.owned_by(self.user).get(name="Italy").delete()
        Tag.objects.owned_by(self.user).get(name="Travel").delete()

        self._scan(hierarchical_subject="Travel|Italy")

        self.assertEqual({}, self._tree())
