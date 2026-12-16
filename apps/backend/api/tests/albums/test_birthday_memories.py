import datetime

from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from api.tests.utils import (
    create_test_face,
    create_test_person,
    create_test_photo,
    create_test_user,
)
from api.views.memories import birthday_occasion, birthday_windows

UTC = datetime.UTC


def date(year, month, day):
    return datetime.date(year, month, day)


class BirthdayWindowTest(SimpleTestCase):
    def test_no_birthday_far_from_the_day(self):
        self.assertIsNone(birthday_occasion(date(2026, 8, 24), date(2019, 5, 3), 3))
        self.assertEqual(birthday_windows(date(2026, 8, 24), date(2019, 5, 3), 3), [])

    def test_the_birthday_counts_three_days_either_side(self):
        born = date(2019, 5, 3)
        for day in (date(2026, 4, 30), date(2026, 5, 3), date(2026, 5, 6)):
            with self.subTest(day=day):
                self.assertEqual(birthday_occasion(day, born, 3), date(2026, 5, 3))
        self.assertIsNone(birthday_occasion(date(2026, 4, 29), born, 3))
        self.assertIsNone(birthday_occasion(date(2026, 5, 7), born, 3))

    def test_one_window_per_year_since_the_birth_nearest_first(self):
        windows = birthday_windows(date(2026, 5, 3), date(2023, 5, 3), 3)
        self.assertEqual(
            windows,
            [
                (1, date(2025, 5, 3), date(2025, 4, 30), date(2025, 5, 6)),
                (2, date(2024, 5, 3), date(2024, 4, 30), date(2024, 5, 6)),
                (3, date(2023, 5, 3), date(2023, 5, 3), date(2023, 5, 6)),
            ],
        )

    def test_a_birthday_across_new_year(self):
        windows = birthday_windows(date(2026, 12, 30), date(2024, 1, 1), 3)
        self.assertEqual(
            [anchor for _, anchor, _, _ in windows],
            [date(2026, 1, 1), date(2025, 1, 1), date(2024, 1, 1)],
        )
        self.assertEqual(windows[0][0], 1)

    def test_a_leap_day_birthday_is_the_28th_in_common_years(self):
        born = date(2020, 2, 29)
        self.assertEqual(
            birthday_occasion(date(2027, 2, 28), born, 0), date(2027, 2, 28)
        )
        windows = birthday_windows(date(2028, 2, 29), born, 0)
        self.assertEqual(
            [anchor for _, anchor, _, _ in windows],
            [date(2027, 2, 28), date(2026, 2, 28), date(2025, 2, 28), date(2024, 2, 29)]
            + [
                date(2023, 2, 28),
                date(2022, 2, 28),
                date(2021, 2, 28),
                date(2020, 2, 29),
            ],
        )


class BirthdayMemoriesViewTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.emma = create_test_person(
            name="Emma", cluster_owner=self.user, birth_date=date(2019, 5, 3)
        )

    def photo_of(self, person, day, owner=None):
        photo = create_test_photo(
            owner=owner or self.user,
            exif_timestamp=datetime.datetime(
                day.year, day.month, day.day, 12, tzinfo=UTC
            ),
        )
        if person is not None:
            create_test_face(photo=photo, person=person)
        return photo

    def results(self, day="2026-05-04", birthdays="true", **params):
        response = self.client.get(
            "/api/memories", {"date": day, "birthdays": birthdays, **params}
        )
        self.assertEqual(response.status_code, 200)
        return response.json()["results"]

    def birthdays(self, **params):
        return [m for m in self.results(**params) if m["type"] == "birthday"]

    @staticmethod
    def hashes(memory):
        return {item["image_hash"] for item in memory["items"]}

    def test_one_memory_per_year_of_the_persons_photos_around_the_birthday(self):
        first = self.photo_of(self.emma, date(2024, 5, 1))
        second = self.photo_of(self.emma, date(2024, 5, 3))
        older = self.photo_of(self.emma, date(2022, 5, 6))
        memories = self.birthdays()
        self.assertEqual(
            [m["id"] for m in memories],
            [
                f"birthday-{self.emma.pk}-2024",
                f"birthday-{self.emma.pk}-2022",
            ],
        )
        latest, earlier = memories
        self.assertEqual(self.hashes(latest), {first.image_hash, second.image_hash})
        self.assertEqual(latest["person"], {"id": self.emma.pk, "name": "Emma"})
        self.assertEqual(latest["age"], 5)
        self.assertEqual(latest["years_ago"], 2)
        self.assertEqual(latest["date"], "2024-05-03")
        self.assertEqual(self.hashes(earlier), {older.image_hash})
        self.assertEqual(earlier["age"], 3)

    def test_photos_outside_the_window_or_without_the_person_stay_out(self):
        self.photo_of(self.emma, date(2024, 4, 29))
        self.photo_of(self.emma, date(2024, 5, 7))
        self.photo_of(None, date(2024, 5, 3))
        self.photo_of(
            create_test_person(name="Jonas", cluster_owner=self.user), date(2024, 5, 3)
        )
        self.assertEqual(self.birthdays(), [])

    def test_no_birthday_memories_away_from_the_birthday(self):
        self.photo_of(self.emma, date(2024, 5, 3))
        self.assertEqual(self.birthdays(day="2026-05-08"), [])
        self.assertEqual(len(self.birthdays(day="2026-04-30")), 1)

    def test_this_years_birthday_is_not_a_memory_yet(self):
        self.photo_of(self.emma, date(2026, 5, 3))
        self.assertEqual(self.birthdays(), [])

    def test_a_person_without_a_birth_date_has_no_birthday(self):
        jonas = create_test_person(name="Jonas", cluster_owner=self.user)
        self.photo_of(jonas, date(2024, 5, 3))
        self.emma.birth_date = None
        self.emma.save()
        self.photo_of(self.emma, date(2024, 5, 3))
        self.assertEqual(self.birthdays(), [])

    def test_only_the_owners_people_and_photos(self):
        other = create_test_user()
        theirs = create_test_person(
            name="Emma", cluster_owner=other, birth_date=date(2019, 5, 3)
        )
        self.photo_of(theirs, date(2024, 5, 3), owner=other)
        self.photo_of(self.emma, date(2024, 5, 3), owner=other)
        self.photo_of(theirs, date(2024, 5, 3))
        self.assertEqual(self.birthdays(), [])

    def test_a_hidden_person_has_no_birthday_memories(self):
        self.photo_of(self.emma, date(2024, 5, 3))
        self.emma.hidden = True
        self.emma.save()
        self.assertEqual(self.birthdays(), [])

    def test_a_deleted_face_does_not_count(self):
        photo = create_test_photo(
            owner=self.user,
            exif_timestamp=datetime.datetime(2024, 5, 3, 12, tzinfo=UTC),
        )
        create_test_face(photo=photo, person=self.emma, deleted=True)
        self.assertEqual(self.birthdays(), [])

    def test_two_faces_of_the_person_on_one_photo_count_once(self):
        photo = self.photo_of(self.emma, date(2024, 5, 3))
        create_test_face(photo=photo, person=self.emma)
        (memory,) = self.birthdays()
        self.assertEqual(memory["numberOfItems"], 1)
        self.assertEqual(len(memory["items"]), 1)

    def test_a_leap_day_birthday_in_a_common_year(self):
        leap = create_test_person(
            name="Lea", cluster_owner=self.user, birth_date=date(2020, 2, 29)
        )
        on_the_28th = self.photo_of(leap, date(2023, 2, 28))
        (memory,) = self.birthdays(day="2027-02-28")
        self.assertEqual(memory["date"], "2023-02-28")
        self.assertEqual(memory["age"], 3)
        self.assertEqual(self.hashes(memory), {on_the_28th.image_hash})

    def test_birthdays_come_first_and_leave_the_day_memories_alone(self):
        self.photo_of(self.emma, date(2024, 5, 3))
        kinds = [m["type"] for m in self.results()]
        self.assertEqual(kinds, ["birthday", "years_ago"])
        day_memory = self.results()[1]
        self.assertIsNone(day_memory["person"])
        self.assertIsNone(day_memory["age"])
        self.assertEqual(day_memory["id"], "years_ago-2024")

    def test_a_client_that_does_not_ask_gets_no_birthdays(self):
        self.photo_of(self.emma, date(2024, 5, 3))
        self.assertEqual(
            [m["type"] for m in self.results(birthdays="false")], ["years_ago"]
        )
        response = self.client.get("/api/memories", {"date": "2026-05-04"})
        self.assertEqual([m["type"] for m in response.json()["results"]], ["years_ago"])

    def test_a_birthday_alone_does_not_stop_the_month_fallback(self):
        self.photo_of(self.emma, date(2024, 5, 3))
        kinds = [m["type"] for m in self.results(window=0)]
        self.assertEqual(kinds, ["birthday", "month_years_ago"])
