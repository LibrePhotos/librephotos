import threading
import time

from api.photos.allowed_folders import FolderProblem, library_path, reading_problem

ANSWER_WITHIN = 1.0
NOT_ANSWERING_AFTER = 15.0


class _Question:
    def __init__(self) -> None:
        self.asked_at = time.monotonic()
        self.answered = threading.Event()


_lock = threading.Lock()
_open: dict[str, _Question] = {}
_known: dict[str, FolderProblem | None] = {}


def _ask(path: str, question: _Question) -> None:
    problem: FolderProblem | None = "folder_unreadable"
    try:
        problem = reading_problem(path)
    finally:
        with _lock:
            _known[path] = problem
            del _open[path]
        question.answered.set()


def _question_about(path: str) -> _Question:
    with _lock:
        question = _open.get(path)
        if question is None:
            question = _Question()
            threading.Thread(
                target=_ask, args=(path, question), name="folder-answer", daemon=True
            ).start()
            _open[path] = question
        return question


def problem_without_waiting(folder: str) -> FolderProblem | None:
    path = library_path(folder)
    question = _question_about(path)
    waited = time.monotonic() - question.asked_at
    question.answered.wait(max(0.0, ANSWER_WITHIN - waited))
    with _lock:
        if waited >= NOT_ANSWERING_AFTER and _open.get(path) is question:
            _known[path] = "drive_not_connected"
        return _known.get(path)
