import threading
import time
from unittest import mock

from django.test import TestCase
from rest_framework.test import APIClient

from api.photos import folder_answer
from api.photos.folder_answer import NOT_ANSWERING_AFTER, problem_without_waiting
from api.tests.utils import create_test_user

NETWORK_DRIVE = "/nas/Fotos"
URL = "/api/library/preparation/"


class DeadNetworkDrive:
    def __init__(self):
        self.asked = 0
        self.answer = None
        self.gate = threading.Event()

    def __call__(self, path):
        self.asked += 1
        self.gate.wait(60)
        return self.answer

    def let_go(self):
        self.gate.set()

    def answers(self, problem):
        [question] = folder_answer._open.values()
        self.answer = problem
        self.gate.set()
        question.answered.wait(10)
        self.gate = threading.Event()


class FolderThatDoesNotAnswerTest(TestCase):
    def setUp(self):
        folder_answer._known.clear()
        self.drive = DeadNetworkDrive()
        self.addCleanup(self.wait_for_open_questions)
        self.addCleanup(self.drive.let_go)
        for target, value in (
            ("reading_problem", self.drive),
            ("library_path", lambda path: path),
            ("ANSWER_WITHIN", 0.05),
        ):
            patcher = mock.patch(f"api.photos.folder_answer.{target}", value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def wait_for_open_questions(self):
        for question in list(folder_answer._open.values()):
            question.answered.wait(10)

    def much_later(self):
        for question in folder_answer._open.values():
            question.asked_at -= NOT_ANSWERING_AFTER

    def ask(self):
        return problem_without_waiting(NETWORK_DRIVE)

    def test_the_polled_endpoint_answers_and_asks_the_drive_once(self):
        user = create_test_user(scan_directory=NETWORK_DRIVE)
        client = APIClient()
        client.force_authenticate(user=user)

        started = time.monotonic()
        answers = [client.get(URL).json()["folder_problem"] for _ in range(20)]

        self.assertLess(time.monotonic() - started, 5)
        self.assertEqual([None] * 20, answers)
        self.assertEqual(1, self.drive.asked)

        self.much_later()
        self.assertEqual(
            "drive_not_connected", client.get(URL).json()["folder_problem"]
        )
        self.assertEqual(1, self.drive.asked)

    def test_the_last_answer_stays_while_the_drive_is_asked_again(self):
        self.assertIsNone(self.ask())
        self.drive.answers("drive_not_connected")

        self.assertEqual("drive_not_connected", self.ask())
        self.assertEqual(2, self.drive.asked)

        self.drive.answers(None)
        self.assertIsNone(self.ask())

    def test_a_drive_that_comes_back_is_believed(self):
        self.ask()
        self.much_later()
        self.assertEqual("drive_not_connected", self.ask())

        self.drive.answers(None)

        self.assertIsNone(self.ask())
