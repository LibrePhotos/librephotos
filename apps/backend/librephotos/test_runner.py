import multiprocessing

from django.test.runner import DiscoverRunner, ParallelTestSuite

django_init_worker = ParallelTestSuite.init_worker


def init_worker_that_may_start_processes(*args: object, **kwargs: object) -> None:
    multiprocessing.current_process().daemon = False
    django_init_worker(*args, **kwargs)


class ParallelSuiteThatMayStartProcesses(ParallelTestSuite):
    init_worker = init_worker_that_may_start_processes


class TestRunner(DiscoverRunner):
    parallel_test_suite = ParallelSuiteThatMayStartProcesses
