import { Box, Checkbox, Image } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Person } from "../../api_client/albums/hooks";
import { CollectionCard, collectionCardImageClass } from "../common/CollectionCard";
import { faceImageUrl } from "../facedashboard/personCover";
import { Tile } from "../Tile";
import classes from "./PersonCard.module.css";

type PersonShown = Pick<Person, "id" | "name" | "video" | "face_count" | "face_photo_url" | "face_url">;

type Props = Readonly<{
  person: PersonShown;
  /** The card's width; it is a third taller. */
  size: number;
  /** The ⋮ menu's items. */
  menuItems?: ReactNode;
  onMenuOpen?: (trigger: HTMLButtonElement) => void;
  selected?: boolean;
  onToggleSelected?: (id: string) => void;
}>;

const PLACEHOLDER = "/unknown_user.jpg";

/** The legacy name of the catch-all person, shown as the placeholder rather than one of its faces. */
const LEGACY_UNKNOWN_NAME = "unknown";

/**
 * The picture: their cover face crop, else the whole cover photo, else (or for nobody in
 * particular) the placeholder. Decorative: the name is on the card.
 */
function PersonPicture({ person, size }: Readonly<{ person: PersonShown; size: number }>) {
  const hasFaces = person.face_count > 0 && person.name !== LEGACY_UNKNOWN_NAME;
  const height = Math.round((size * 4) / 3);
  if (hasFaces && person.face_url) {
    return (
      <Image
        src={faceImageUrl(person.face_url)}
        fallbackSrc={PLACEHOLDER}
        w={size}
        h={height}
        className={collectionCardImageClass}
        alt=""
      />
    );
  }
  if (hasFaces && person.face_photo_url) {
    return (
      <Tile
        video={person.video}
        width={size}
        height={height}
        image_hash={person.face_photo_url}
        className={collectionCardImageClass}
      />
    );
  }
  return <Image src={PLACEHOLDER} w={size} h={height} className={collectionCardImageClass} alt="" />;
}

/**
 * A person on the People page: a 3:4 portrait of their face with their name on it, like the album
 * covers (CollectionCard). No count, as Apple: the card's face_count counts faces, not the photos
 * the person page counts, and two numbers for one person read as a contradiction. It opens the person unless they have no faces to show.
 */
export function PersonCard({ person, size, menuItems, onMenuOpen, selected = false, onToggleSelected }: Props) {
  const { t } = useTranslation();
  const card = (
    <CollectionCard
      shape="portrait"
      size={size}
      title={person.name}
      media={<PersonPicture person={person} size={size} />}
      renderLink={
        person.face_count === 0
          ? undefined
          : props => <Link {...props} to="/album/persons/$id" params={{ id: person.id }} />
      }
      menuLabel={t("moreactions")}
      menuItems={menuItems}
      onMenuOpen={onMenuOpen}
    />
  );
  if (!onToggleSelected) return card;
  return (
    <Box pos="relative">
      <Checkbox
        aria-label={t("personalbum.selectperson", { name: person.name })}
        checked={selected}
        onChange={() => onToggleSelected(person.id)}
        pos="absolute"
        top={8}
        left={8}
        className={classes.selectionCheckbox}
        radius="xl"
        size="md"
      />
      {card}
    </Box>
  );
}
