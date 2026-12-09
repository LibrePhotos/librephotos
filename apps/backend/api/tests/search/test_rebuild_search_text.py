from api.directory_watcher.generated_content import discard_generated_content
from api.faces.labels import recreate_search_captions
from api.models.photo import Photo
from api.models.photo_caption import PhotoCaption
from api.models.photo_search import PhotoSearch
from api.photos.files import MoveOutcome, move_photo_files
from api.tests.photos.move_fixtures import LibraryTestCase


class RebuildSearchTextTest(LibraryTestCase):
    def test_face_rebuild_keeps_caption_changed_after_loading_the_photo(self) -> None:
        photo = self.photo()
        caption, _ = PhotoCaption.objects.get_or_create(photo=photo)
        caption.set_captions({"user_caption": "outdated wording"})
        loaded = Photo.objects.select_related("caption_instance").get(pk=photo.pk)
        caption.set_captions({"user_caption": "río bridge"})

        recreate_search_captions([loaded])

        search = PhotoSearch.objects.get(photo=photo)
        self.assertIn("río bridge", search.search_captions)
        self.assertIn("rio bridge", search.search_folded)
        self.assertNotIn("outdated wording", search.search_captions)

    def test_caption_job_keeps_path_changed_after_loading_its_input(self) -> None:
        photo = self.photo()
        caption, _ = PhotoCaption.objects.get_or_create(photo=photo)
        caption.set_captions({"user_caption": "keep me"})
        job_caption = PhotoCaption.objects.select_related("photo__main_file").get(
            photo=photo
        )
        assert job_caption.photo.main_file is not None
        old_path = job_caption.photo.main_file.path

        self.assertIs(MoveOutcome.MOVED, move_photo_files(photo, self.target, "skip"))
        photo.refresh_from_db()
        assert photo.main_file is not None
        job_caption.store_generated_caption("new generated caption")

        search = PhotoSearch.objects.get(photo=photo)
        self.assertIn(photo.main_file.path, search.search_captions)
        self.assertIn("new generated caption", search.search_captions)
        self.assertIn("keep me", search.search_captions)
        self.assertNotIn(old_path, search.search_captions)

    def test_replacement_keeps_new_user_caption_but_drops_old_generated_text(
        self,
    ) -> None:
        photo = self.photo()
        caption, _ = PhotoCaption.objects.get_or_create(photo=photo)
        caption.set_captions({"user_caption": "before", "im2txt": "previous picture"})
        loaded = Photo.objects.select_related("caption_instance").get(pk=photo.pk)
        caption.set_captions({"user_caption": "after"})

        discard_generated_content(loaded)

        search = PhotoSearch.objects.get(photo=photo)
        self.assertIn("after", search.search_captions)
        self.assertNotIn("before", search.search_captions)
        self.assertNotIn("previous picture", search.search_captions)
