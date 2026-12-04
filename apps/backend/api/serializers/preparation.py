from typing import get_args

from rest_framework import serializers

from api.jobs.preparation import (
    LibraryPreparation,
    ModelDownload,
    RecognitionPreparation,
    RecognitionState,
    ScanPreparation,
    ScanState,
)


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


class LibraryPreparationSerializer(serializers.Serializer[LibraryPreparation]):
    scan = ScanPreparationSerializer()
    folder_missing = serializers.BooleanField(
        help_text="The scan directory is gone or cannot be read; only checked while "
        "the caller has no photos"
    )
    recognition = RecognitionPreparationSerializer()
    download = ModelDownloadSerializer(
        allow_null=True, help_text="The model download that is queued or running"
    )
