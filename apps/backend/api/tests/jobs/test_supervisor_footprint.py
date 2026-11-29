from django.core.management import load_command_class
from django.test import SimpleTestCase


class SupervisorChecksTest(SimpleTestCase):
    def test_run_workers_starts_without_the_system_checks(self):
        command = load_command_class("api", "run_workers")

        self.assertFalse(command.requires_system_checks)
