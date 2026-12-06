from rest_framework import serializers


class UseDriveRequest(serializers.Serializer[None]):
    path = serializers.CharField(help_text="The path of an offered drive")


class OfferedDriveSerializer(serializers.Serializer[None]):
    path = serializers.CharField()
    name = serializers.CharField(help_text="The drive letter or the name of the drive")
    another_drive = serializers.BooleanField(
        help_text="Whether this is another drive with a copy of the photos"
    )
    photos_not_there = serializers.IntegerField(
        help_text="How many of the known photos are not on it"
    )


class PhotoDriveSerializer(serializers.Serializer[None]):
    watching = serializers.BooleanField(
        help_text="Whether the program looks for the drive with the photos"
    )
    switched_to = serializers.CharField(
        help_text="The drive the library was switched to; empty when it was not"
    )
    offers = OfferedDriveSerializer(many=True)
