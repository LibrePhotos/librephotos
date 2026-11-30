from unittest.mock import MagicMock, patch

from django.test import TestCase, override_settings

from api.directory_watcher.processing_jobs import generate_caption_job, generate_tag_job
from api.metadata import edits
from api.models import LongRunningJob, MetadataEdit, PhotoMetadata
from api.models.photo_caption import PhotoCaption
from api.search.semantic import OPENCLIP
from api.tests.utils import create_test_photo, create_test_user

GENERATE_CAPTION = "api.classification.captioning.generate_caption"
CAPTIONING_AVAILABLE = (
    "api.directory_watcher.processing_jobs.captioning.captioning_available"
)
TAGS_SIDECAR = "api.search.semantic.sidecars.post"


def _running_job(user, job_type):
    job = LongRunningJob.create_job(user=user, job_type=job_type, start_now=True)
    job.update_progress(current=0, target=1)
    return job


def _tags_reply(tags):
    response = MagicMock()
    response.status_code = 200
    response.raise_for_status.return_value = None
    response.json.return_value = {"tags": {"tags": tags}}
    return response


def _captions(photo):
    return PhotoCaption.objects.get(photo=photo).captions_json


class CaptionJobKeepsTheUsersCaptionTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def _caption_while(self, photo, user_edit):
        job = _running_job(self.user, LongRunningJob.JOB_GENERATE_CAPTIONS)

        def sidecar(**kwargs):
            user_edit()
            return "a dog on a beach"

        with (
            patch(CAPTIONING_AVAILABLE, return_value=True),
            patch(GENERATE_CAPTION, side_effect=sidecar),
        ):
            generate_caption_job(photo.pk, job.job_id)

    def test_a_caption_typed_during_the_sidecar_call_is_kept(self):
        photo = create_test_photo(owner=self.user)

        self._caption_while(
            photo, lambda: edits.set_caption(photo, "my own caption", self.user)
        )

        captions = _captions(photo)
        self.assertEqual("my own caption", captions["user_caption"])
        self.assertEqual("a dog on a beach", captions["im2txt"])

    def test_a_caption_cleared_during_the_sidecar_call_stays_cleared(self):
        photo = create_test_photo(
            owner=self.user,
            captions_json={"user_caption": "old words", "im2txt": "a cat"},
        )

        self._caption_while(photo, lambda: edits.set_caption(photo, "", self.user))

        captions = _captions(photo)
        self.assertEqual("", captions["user_caption"])
        self.assertEqual("a dog on a beach", captions["im2txt"])


@override_settings(FEATURE_SCENE_CLASSIFICATION=True)
class TagJobKeepsTheUsersCaptionTest(TestCase):
    def test_a_caption_typed_during_the_tags_call_is_kept(self):
        user = create_test_user()
        photo = create_test_photo(owner=user)
        job = _running_job(user, LongRunningJob.JOB_GENERATE_TAGS)

        def sidecar(*args, **kwargs):
            edits.set_caption(photo, "our summer", user)
            return _tags_reply(["beach"])

        with patch(TAGS_SIDECAR, side_effect=sidecar):
            generate_tag_job(photo.pk, job.job_id)

        captions = _captions(photo)
        self.assertEqual("our summer", captions["user_caption"])
        self.assertEqual({"tags": ["beach"]}, captions[OPENCLIP])


class UserCaptionKeepsTheGeneratedCaptionTest(TestCase):
    def test_a_caption_generated_while_the_user_saves_is_kept(self):
        user = create_test_user()
        photo = create_test_photo(owner=user)
        job = _running_job(user, LongRunningJob.JOB_GENERATE_CAPTIONS)
        manager = PhotoCaption.objects
        real_get_or_create = manager.get_or_create
        user_loads = []

        def job_stores_after_the_users_load(*args, **kwargs):
            loaded = real_get_or_create(*args, **kwargs)
            if not user_loads:
                user_loads.append(loaded)
                generate_caption_job(photo.pk, job.job_id)
            return loaded

        with (
            patch(CAPTIONING_AVAILABLE, return_value=True),
            patch(GENERATE_CAPTION, return_value="a dog"),
            patch.object(manager, "get_or_create", job_stores_after_the_users_load),
        ):
            edits.set_caption(photo, "my own caption", user)

        captions = _captions(photo)
        self.assertEqual("my own caption", captions["user_caption"])
        self.assertEqual("a dog", captions["im2txt"])


class CaptionEditRecordsTheCaptionItReplacedTest(TestCase):
    def test_a_description_imported_before_the_lock_is_the_old_value(self):
        user = create_test_user()
        photo = create_test_photo(owner=user)
        manager = PhotoCaption.objects
        real_get_or_create = manager.get_or_create
        user_loads = []

        def scan_imports_after_the_load(*args, **kwargs):
            loaded = real_get_or_create(*args, **kwargs)
            if not user_loads:
                user_loads.append(loaded)
                PhotoMetadata._import_description_to_caption(photo, "from the camera")
            return loaded

        with patch.object(manager, "get_or_create", scan_imports_after_the_load):
            edits.set_caption(photo, "typed", user)

        edit = MetadataEdit.objects.get(photo=photo, field_name="caption")
        self.assertEqual("from the camera", edit.old_value)
        self.assertEqual("typed", edit.new_value)
        self.assertEqual("typed", _captions(photo)["user_caption"])
