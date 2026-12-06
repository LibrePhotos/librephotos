import datetime
from unittest import mock

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import LibraryShare
from api.models.library_share import (
    one_read_of_received_shares,
    received_library_shares,
)
from api.serializers.photos import PhotoSerializer, PhotoSummarySerializer
from api.sharing import grants, indirect
from api.tests.sharing_and_public.test_library_share_search import search_by_meaning
from api.tests.utils import (
    create_test_album_thing,
    create_test_album_user,
    create_test_library_share,
    create_test_photo,
    create_test_user,
)
from api.timeline.days import day_id
from api.views import sharing

DAY = datetime.date(2025, 10, 18)
NOON = timezone.make_aware(datetime.datetime(2025, 10, 18, 12, 0))


def client_for(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def rendering_after(step):
    original = PhotoSummarySerializer.to_representation
    done = []

    def render(serializer, instance):
        if not done:
            done.append(step())
        return original(serializer, instance)

    return mock.patch.object(PhotoSummarySerializer, "to_representation", render), done


class LeavingDuringADayPageTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.photo = create_test_photo(
            owner=self.owner,
            exif_timestamp=NOON,
            exif_gps_lat=47.99,
            exif_gps_lon=11.34,
            search_location="Starnberg Bavaria",
            rating=5,
        )
        self.share = create_test_library_share(
            owner=self.owner, recipient=self.recipient, show_in_timeline=True
        )

    def leave(self):
        url = f"/api/library-shares/{self.share.pk}/"
        return client_for(self.recipient).delete(url).status_code

    def item(self, params):
        url = f"/api/days/{day_id(DAY)}/photos/"
        response = client_for(self.recipient).get(url, params)
        self.assertEqual(response.status_code, 200, response.content)
        [item] = [i for i in response.json()["items"] if i["id"] == str(self.photo.pk)]
        return item

    def assert_redacted(self, item):
        self.assertEqual(item["location"], "")
        self.assertIsNone(item["exif_gps_lat"])
        self.assertIsNone(item["exif_gps_lon"])
        self.assertEqual(item["rating"], 0)

    def test_leaving_after_the_library_page_read_its_photos(self):
        patch, left = rendering_after(self.leave)
        with patch:
            item = self.item({"library": self.owner.pk})
        self.assertEqual(left, [204])
        self.assertFalse(LibraryShare.objects.filter(pk=self.share.pk).exists())
        self.assert_redacted(item)

    def test_leaving_after_the_timeline_page_read_its_photos(self):
        patch, left = rendering_after(self.leave)
        with patch:
            item = self.item({"libraries": "true"})
        self.assertEqual(left, [204])
        self.assert_redacted(item)

    def test_the_switches_read_first_decide_for_the_whole_page(self):
        def turn_location_on():
            LibraryShare.objects.filter(pk=self.share.pk).update(share_location=True)
            return True

        patch, turned = rendering_after(turn_location_on)
        with patch:
            item = self.item({"library": self.owner.pk})
        self.assertEqual(turned, [True])
        self.assert_redacted(item)


class LibraryViewLookupTest(TestCase):
    def test_an_owner_missing_from_the_shares_read_gets_nothing(self):
        viewer, owner, stranger = (
            create_test_user(),
            create_test_user(),
            create_test_user(),
        )
        share = create_test_library_share(
            owner=owner, recipient=viewer, share_location=True
        )
        lookup = grants.LibraryViewLookup.of_shares(viewer, [share])

        self.assertTrue(lookup.for_owner(owner.pk).location)
        self.assertEqual(lookup.for_owner(stranger.pk), grants.LibraryGrant())
        self.assertIsNone(lookup.for_owner(viewer.pk))
        self.assertIsNone(lookup.for_owner(None))


class SharedWithYouListsReadTheSharesOnceTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.viewer = create_test_user()
        self.photo = create_test_photo(
            owner=self.owner,
            exif_gps_lat=48.1371,
            exif_gps_lon=11.5754,
            search_location="Home Street",
        )
        create_test_album_thing(
            owner=self.owner, title="tram", thing_type="openclip_vitb32_tag"
        ).photos.add(self.photo)
        album = create_test_album_user(owner=self.owner, members_share_location=False)
        album.photos.add(self.photo)
        album.shared_to.add(self.viewer)

    def test_a_library_share_made_during_the_list_does_not_lift_the_album_rule(self):
        original = indirect.redact_indirect_rows

        def share_then_redact(rows, viewer, *args):
            create_test_library_share(
                owner=self.owner, recipient=self.viewer, share_location=True
            )
            return original(rows, viewer, *args)

        with mock.patch.object(sharing, "redact_indirect_rows", share_then_redact):
            response = client_for(self.viewer).get(
                "/api/photos/shared/tome/things/photos/", {"title": "tram"}
            )
        self.assertEqual(response.status_code, 200, response.content)
        [row] = response.json()["results"]
        self.assertEqual(row["id"], str(self.photo.pk))
        self.assertIsNone(row["exif_gps_lat"])
        self.assertEqual(row["location"], "")


class LeavingDuringASearchTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.photo = create_test_photo(
            owner=self.owner,
            exif_timestamp=NOON,
            exif_gps_lat=47.99,
            exif_gps_lon=11.34,
            search_location="Starnberg Bavaria",
            rating=5,
        )
        create_test_album_thing(
            owner=self.owner, title="tram", thing_type="openclip_vitb32_tag"
        ).photos.add(self.photo)
        self.share = create_test_library_share(
            owner=self.owner, recipient=self.recipient, show_in_timeline=True
        )
        search_by_meaning(self, {})

    def leave(self):
        url = f"/api/library-shares/{self.share.pk}/"
        return client_for(self.recipient).delete(url).status_code

    def search(self):
        patch, left = rendering_after(self.leave)
        with patch:
            response = client_for(self.recipient).get(
                "/api/photos/searchlist/", {"search": "tram"}
            )
        self.assertEqual(left, [204])
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]

    def assert_redacted(self, item):
        self.assertEqual(item["id"], str(self.photo.pk))
        self.assertEqual(item["location"], "")
        self.assertIsNone(item["exif_gps_lat"])
        self.assertEqual(item["rating"], 0)

    def test_the_ranked_search(self):
        [item] = self.search()
        self.assert_redacted(item)

    def test_the_grouped_search(self):
        self.recipient.semantic_search_topk = 0
        self.recipient.save(update_fields=["semantic_search_topk"])
        [group] = self.search()
        [item] = group["items"]
        self.assert_redacted(item)


class OneReadOfTheSharesPerRequestTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.photo = create_test_photo(
            owner=self.owner,
            exif_gps_lat=47.99,
            exif_gps_lon=11.34,
            search_location="Starnberg Bavaria",
            rating=5,
        )
        self.share = create_test_library_share(
            owner=self.owner, recipient=self.recipient
        )

    def test_leaving_while_the_photo_detail_renders(self):
        original = PhotoSerializer.to_representation
        left = []

        def leave_then_render(serializer, instance):
            if not left:
                url = f"/api/library-shares/{self.share.pk}/"
                left.append(client_for(self.recipient).delete(url).status_code)
            return original(serializer, instance)

        with mock.patch.object(PhotoSerializer, "to_representation", leave_then_render):
            response = client_for(self.recipient).get(f"/api/photos/{self.photo.pk}/")
        self.assertEqual(left, [204])
        self.assertEqual(response.status_code, 200, response.content)
        detail = response.json()
        self.assertIsNone(detail["exif_gps_lat"])
        self.assertEqual(detail["search_location"], "")
        self.assertEqual(detail["rating"], 0)

    def test_the_shares_are_read_once_inside_a_request(self):
        with one_read_of_received_shares():
            first = received_library_shares(self.recipient)
            self.share.delete()
            with self.assertNumQueries(0):
                again = received_library_shares(self.recipient)
        self.assertEqual([s.pk for s in again], [s.pk for s in first])
        self.assertEqual(received_library_shares(self.recipient), [])
