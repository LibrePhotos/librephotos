import type { Photo } from "@librephotos/api-client";
import React from "react";
import { useTranslation } from "react-i18next";
import { ageNote } from "../album/personAge";
import { agesOnPhoto } from "./personAgeOnPhoto";
import { usePersonBirthDates } from "./personBirthDates";
import classes from "./SlideshowPeopleAges.module.css";

type SlideshowPhoto = Pick<Photo, "people" | "exif_timestamp">;

type Props = Readonly<{
  showing: boolean;
  isPublic: boolean;
  photo: SlideshowPhoto | null | undefined;
}>;

function PeopleAges({ photo }: Readonly<{ photo: SlideshowPhoto }>) {
  const { t } = useTranslation();
  const birthDates = usePersonBirthDates(false);
  const ages = agesOnPhoto(photo.people ?? [], birthDates, photo.exif_timestamp);
  if (ages.length === 0) return null;
  return (
    <div className={classes.overlay}>
      {ages.map(({ name, age }) => (
        <span key={name} className={classes.person}>
          {`${name} · ${ageNote(t, age)}`}
        </span>
      ))}
    </div>
  );
}

export function SlideshowPeopleAges({ showing, isPublic, photo }: Props) {
  if (!showing || isPublic || !photo) return null;
  return <PeopleAges photo={photo} />;
}
