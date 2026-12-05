from typing import get_args

from rest_framework import serializers

from api.jobs.preparation import (
    LibraryPreparation,
    ModelDownload,
    RecognitionPreparation,
    RecognitionState,
    ScanPreparation,
    ScanState,
    WatchPreparation,
)
from api.photos.allowed_folders import FolderProblem


class ScanPreparationSerializer(serializers.Serializer[ScanPreparation]):
    state = serializers.ChoiceField(
        choices=list(get_args(ScanState)),
        help_text="waiting: queued, not started. failed: no scan is open and the "
        "newest one failed",
    )
    current = serializers.IntegerField(help_text="Files read so far")
    target = serializers.IntegerField(
        help_text="Files to read; 0 while the scan still looks for them"
    )
    last_finished_job = serializers.CharField(
        allow_null=True, help_text="The newest scan that ended, however it ended"
    )


class RecognitionPreparationSerializer(serializers.Serializer[RecognitionPreparation]):
    state = serializers.ChoiceField(
        choices=list(get_args(RecognitionState)),
        help_text="Whether search can find every photo the scan read. waiting: "
        "for the download or for another job. models_missing: the models are not "
        "there and nothing downloads them. download_failed: the same, and the "
        "newest download failed",
    )
    current = serializers.IntegerField(help_text="Photos recognised by this run")
    target = serializers.IntegerField(help_text="Photos this run recognises")


class ModelDownloadSerializer(serializers.Serializer[ModelDownload]):
    received_bytes = serializers.IntegerField()
    total_bytes = serializers.IntegerField(
        help_text="Every model the turned-on features need, installed ones included"
    )


class WatchPreparationSerializer(serializers.Serializer[WatchPreparation]):
    on = serializers.BooleanField(
        help_text="New photos in the caller's folders appear by themselves: the "
        "switch in Site settings is on and the caller has a scan directory"
    )
    network = serializers.BooleanField(
        help_text="A folder of the caller's library is on a network drive, which "
        "is looked at every 6 hours instead"
    )
    limited = serializers.BooleanField(
        help_text="The system allows too few watched folders, so the caller's "
        "folders are looked at every hour instead"
    )
    looked_at = serializers.DateTimeField(
        allow_null=True,
        help_text="When the watch last compared the whole library with the "
        "folders by itself; a scan started by hand does not count",
    )


class LibraryPreparationSerializer(serializers.Serializer[LibraryPreparation]):
    scan = ScanPreparationSerializer()
    folder_problem = serializers.ChoiceField(
        choices=list(get_args(FolderProblem)),
        allow_null=True,
        help_text="Why the scan directory cannot be read; only looked for while the "
        "caller has no photos. A folder that does not answer, such as one on a "
        "network drive that is off, counts as drive_not_connected after a while",
    )
    recognition = RecognitionPreparationSerializer()
    download = ModelDownloadSerializer(
        allow_null=True, help_text="The model download that is queued or running"
    )
    watch = WatchPreparationSerializer()
