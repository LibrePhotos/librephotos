from unittest import TestCase

from django.test import SimpleTestCase, override_settings
from django.test.utils import iter_test_cases

from librephotos.parallel_test_runner import TestRunner, parse_shard, tests_of_shard


class ShardTest(SimpleTestCase):
    class First(TestCase):
        def test_a(self):
            pass

        def test_b(self):
            pass

    class Second(TestCase):
        def test_a(self):
            pass

    class Third(TestCase):
        def test_a(self):
            pass

        def test_b(self):
            pass

    def setUp(self):
        self.tests = [
            self.First("test_a"),
            self.First("test_b"),
            self.Second("test_a"),
            self.Third("test_a"),
            self.Third("test_b"),
        ]

    def test_the_shards_split_the_tests_without_losing_or_repeating_one(self):
        first, second = (tests_of_shard(self.tests, number, 2) for number in (1, 2))

        self.assertCountEqual(self.tests, first + second)
        self.assertEqual([], [test for test in first if test in second])

    def test_a_class_stays_in_one_shard(self):
        first, second = (tests_of_shard(self.tests, number, 2) for number in (1, 2))

        self.assertEqual({self.First, self.Third}, {type(test) for test in first})
        self.assertEqual({self.Second}, {type(test) for test in second})

    def test_one_shard_is_every_test(self):
        self.assertEqual(self.tests, tests_of_shard(self.tests, 1, 1))

    def test_a_shard_outside_the_count_is_refused(self):
        for value in ("0/2", "3/2", "2"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_shard(value)

    def test_the_runner_builds_only_its_shard(self):
        labels = ["api.tests.stats"]
        with override_settings(TEST_SHARD=""):
            everything = TestRunner(verbosity=0).build_suite(labels)

        shards = []
        for number in (1, 2):
            with override_settings(TEST_SHARD=f"{number}/2"):
                runner = TestRunner(verbosity=0, parallel=2)
                shards.append(list(iter_test_cases(runner.build_suite(labels))))

        self.assertCountEqual(
            [test.id() for test in iter_test_cases(everything)],
            [test.id() for shard in shards for test in shard],
        )
        self.assertTrue(all(shards))
