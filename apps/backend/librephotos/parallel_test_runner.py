import multiprocessing
from collections.abc import Iterable, Iterator, Sequence
from unittest import TestCase, TestSuite

from django.conf import settings
from django.test.runner import (
    DiscoverRunner,
    ParallelTestSuite,
    partition_suite_by_case,
)

django_init_worker = ParallelTestSuite.init_worker


def init_worker_that_may_start_processes(*args: object, **kwargs: object) -> None:
    multiprocessing.current_process().daemon = False
    django_init_worker(*args, **kwargs)


class ParallelSuiteThatMayStartProcesses(ParallelTestSuite):
    init_worker = init_worker_that_may_start_processes


def flat_tests(suite: TestSuite) -> Iterator[TestCase]:
    for test in suite:
        if isinstance(test, TestSuite):
            yield from flat_tests(test)
        else:
            yield test


def parse_shard(value: str) -> tuple[int, int]:
    number, count = (int(part) for part in value.split("/"))
    if not 1 <= number <= count:
        raise ValueError(f"TEST_SHARD {value!r} is not <number>/<count>")
    return number, count


def tests_of_shard(
    tests: Iterable[TestCase], number: int, count: int
) -> list[TestCase]:
    class_numbers: dict[type[TestCase], int] = {}
    chosen = []
    for test in tests:
        class_number = class_numbers.setdefault(type(test), len(class_numbers))
        if class_number % count == number - 1:
            chosen.append(test)
    return chosen


class TestRunner(DiscoverRunner):
    parallel_test_suite = ParallelSuiteThatMayStartProcesses

    def build_suite(
        self, test_labels: Sequence[str] | None = None, **kwargs: object
    ) -> TestSuite:
        shard: str = getattr(settings, "TEST_SHARD", "")
        if not shard:
            return super().build_suite(test_labels, **kwargs)
        parallel = self.parallel
        self.parallel = 1
        suite = super().build_suite(test_labels, **kwargs)
        self.parallel = parallel
        suite = self.test_suite(tests_of_shard(flat_tests(suite), *parse_shard(shard)))
        self.log(f"Shard {shard}: {suite.countTestCases()} test(s).")
        if self.parallel > 1:
            subsuites = partition_suite_by_case(suite)
            self.parallel = min(self.parallel, len(subsuites))
            if self.parallel > 1:
                suite = self.parallel_test_suite(
                    subsuites,
                    self.parallel,
                    self.failfast,
                    self.debug_mode,
                    self.buffer,
                )
        return suite
