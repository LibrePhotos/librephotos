from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from constance import config as site_config
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.jobs.processing_status import _start_captions
from api.runtime.features import forget_site_switches
from api.runtime.ml_models import (
    MlModel,
    _iter_required_models,
    do_all_models_exist,
    download_models,
    start_model_download,
)
from api.tests.ml_services.test_ml_model_requirements_and_downloads import (
    _create_captioner,
)
from api.tests.utils import create_test_photo, create_test_user

CAPTIONER = "lfm2_vl_450m"


class CaptionModelOnDemandTest(TestCase):
    def setUp(self) -> None:
        forget_site_switches()
        self.addCleanup(forget_site_switches)
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.models = Path(folder.name) / "data_models"
        media = override_settings(MEDIA_ROOT=folder.name)
        media.enable()
        self.addCleanup(media.disable)
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def _required(self) -> list[str]:
        return [model["name"] for model in _iter_required_models()]

    def _ask_for_one_caption(self) -> None:
        photo = create_test_photo(owner=self.user)
        with patch("api.views.photos.start_model_download", autospec=True):
            response = self.client.post(
                "/api/photosedit/generateim2txt/",
                {"image_hash": photo.image_hash},
                format="json",
            )
        self.assertEqual(503, response.status_code)

    def test_a_new_install_does_not_fetch_it(self) -> None:
        self.assertNotIn(CAPTIONER, self._required())

    def test_an_install_that_has_it_keeps_it_complete(self) -> None:
        _create_captioner(self.models)

        self.assertIn(CAPTIONER, self._required())

    def test_the_first_generate_asks_for_it(self) -> None:
        self._ask_for_one_caption()

        self.assertIn(CAPTIONER, self._required())

    def test_a_caption_job_asks_for_it(self) -> None:
        self.client.post("/api/generate-captions/", {}, format="json")

        self.assertIn(CAPTIONER, self._required())

    def test_the_library_page_asks_for_it(self) -> None:
        _start_captions(self.user)

        self.assertIn(CAPTIONER, self._required())

    def test_reading_the_settings_does_not_ask_for_it(self) -> None:
        self.client.get("/api/sitesettings/")

        self.assertFalse(site_config.CAPTIONS_ASKED_FOR)

    def test_a_download_that_is_running_fetches_it_too(self) -> None:
        fetched: list[str] = []

        def fetch(model: MlModel) -> None:
            if not fetched:
                self._ask_for_one_caption()
            fetched.append(model["name"])

        with patch("api.runtime.ml_models.download_model", side_effect=fetch):
            start_model_download(self.user)
            download_models(self.user)

        self.assertIn(CAPTIONER, fetched)
        self.assertFalse(do_all_models_exist())
