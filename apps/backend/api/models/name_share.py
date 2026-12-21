from __future__ import annotations

from typing import TYPE_CHECKING

from django.contrib.auth.models import AnonymousUser
from django.db import models
from django.db.models import Exists, F, OuterRef, Q

from api.models.face import Face
from api.models.person import Person
from api.models.person_group import PersonGroup
from api.models.scopes import OwnedQuerySet, _account
from api.models.user import User

if TYPE_CHECKING:
    from typing import Self


class NameShareQuerySet(OwnedQuerySet["NameShare"]):
    def received_by(self, user: User | AnonymousUser | None) -> Self:
        account = _account(user)
        if account is None:
            return self.none()
        return self.filter(recipient=account)

    def involving(self, user: User | AnonymousUser | None) -> Self:
        account = _account(user)
        if account is None:
            return self.none()
        return self.filter(self.owner_q(account) | Q(recipient=account))

    def covers_person(self) -> Exists:
        return Exists(
            self.filter(owner=OuterRef("cluster_owner")).filter(
                Q(everyone=True) | Q(groups__persons=OuterRef("pk"))
            )
        )


class NameShare(models.Model):
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="name_shares_given"
    )
    recipient = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="name_shares_received"
    )
    everyone = models.BooleanField(default=False)
    groups = models.ManyToManyField(PersonGroup, related_name="name_shares", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = NameShareQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["owner", "recipient"], name="name_share_once_per_pair"
            ),
            models.CheckConstraint(
                condition=~Q(recipient=F("owner")), name="name_share_not_to_self"
            ),
        ]
        ordering = ("created_at", "id")

    def __str__(self) -> str:
        return f"NameShare {self.owner_id} -> {self.recipient_id}"


class SharedNameFaceQuerySet[M: models.Model](OwnedQuerySet[M]):
    owner_lookup = "face__photo__owner"

    def named_by(self, owner: User) -> Self:
        return self.filter(source_person__cluster_owner=owner)


class NameSuggestion(models.Model):
    face = models.OneToOneField(
        Face, on_delete=models.CASCADE, related_name="name_suggestion"
    )
    source_person = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="name_suggestions"
    )
    similarity = models.FloatField()

    objects = SharedNameFaceQuerySet["NameSuggestion"].as_manager()

    def __str__(self) -> str:
        return f"NameSuggestion of face {self.face_id}"


class NameRejection(models.Model):
    face = models.ForeignKey(
        Face, on_delete=models.CASCADE, related_name="name_rejections"
    )
    source_person = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="name_rejections"
    )

    objects = SharedNameFaceQuerySet["NameRejection"].as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["face", "source_person"], name="name_rejection_once"
            )
        ]

    def __str__(self) -> str:
        return f"NameRejection of face {self.face_id}"


class NameAcceptanceQuerySet(OwnedQuerySet["NameAcceptance"]):
    owner_lookup = "person__cluster_owner"

    def named_by(self, owner: User) -> Self:
        return self.filter(source_person__cluster_owner=owner)

    def still_named(self) -> Self:
        return self.filter(face__person=models.F("person"))


class NameAcceptance(models.Model):
    face = models.OneToOneField(
        Face, on_delete=models.CASCADE, related_name="name_acceptance"
    )
    source_person = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="accepted_as"
    )
    person = models.ForeignKey(
        Person, on_delete=models.CASCADE, related_name="accepted_names"
    )

    objects = NameAcceptanceQuerySet.as_manager()

    def __str__(self) -> str:
        return f"NameAcceptance of face {self.face_id}"


class NameMatchingQuerySet(OwnedQuerySet["NameMatching"]):
    owner_lookup = "user"


class NameMatching(models.Model):
    user = models.OneToOneField(
        User, on_delete=models.CASCADE, primary_key=True, related_name="name_matching"
    )
    requests = models.PositiveBigIntegerField(default=0)

    objects = NameMatchingQuerySet.as_manager()

    def __str__(self) -> str:
        return f"NameMatching of user {self.user_id}"
