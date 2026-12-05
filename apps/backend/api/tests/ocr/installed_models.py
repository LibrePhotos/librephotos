from unittest import TestCase, mock

from api.directory_watcher import processing_jobs


def every_ocr_model_installed(test: TestCase) -> None:
    patcher = mock.patch.object(processing_jobs, "ocr_model_exists", return_value=True)
    patcher.start()
    test.addCleanup(patcher.stop)
