import type { FileVariant, Photo as PhotoType } from "@librephotos/api-client";
import { Anchor, Badge, Box, Collapse, Divider, Group, Stack, Text } from "@mantine/core";
import { IconMovie as Movie, IconPhoto as Photo } from "@tabler/icons-react";
import type { TFunction } from "i18next";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { AllMetadataButton } from "../allmetadata/AllMetadataButton";
import { BreadcrumbPath } from "../common/BreadcrumbPath";
import { ShowInFolderLink } from "../desktopapp/ShowInFolder";
import { fileNameOf, folderOf } from "../photopage/photoPageText";
import { CameraInfoSection } from "./CameraInfoSection";
import { DetailsList } from "./DetailsList";
import { originalHref } from "./editedDownloads";
import { cameraDetails, fileFacts } from "./photoDetails";
import { ROW_ICON } from "./SectionTitle";
import classes from "./Sidebar.module.css";

// Where the text next to a 20px row icon starts (icon plus the Group's default
// md gap), so the toggles and expanded details line up with the rows above.
const TEXT_COLUMN = "calc(20px + var(--mantine-spacing-md))";

/** The badge colour and label of a file variant's type (JPG, RAW, VIDEO, META). */
export function getVariantBadgeProps(variant: FileVariant): { color: string; label: string } {
  const unknownBadge = { color: "gray", label: "FILE" };
  const typeMap: Record<string, { color: string; label: string }> = {
    image: { color: "brand", label: "JPG" },
    raw: { color: "gray", label: "RAW" },
    video: { color: "dark", label: "VIDEO" },
    metadata: { color: "gray", label: "META" },
    unknown: unknownBadge,
  };
  return typeMap[variant.type] || unknownBadge;
}

/** "JPEG", "HEIC", "MP4": the file's format, from its extension; null without one. */
function fileFormat(fileName: string): string | null {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) return null;
  const extension = fileName.slice(dot + 1).toUpperCase();
  return extension === "JPG" ? "JPEG" : extension;
}

/**
 * Basic photo information (filename, dimensions, file size)
 * Includes file variants with a dedicated toggle
 */
function PhotoInfoSection({
  photoDetail,
  category,
  isPublic,
  t,
}: {
  photoDetail: PhotoType;
  category: React.ReactNode;
  isPublic: boolean;
  t: TFunction;
}) {
  const [showVariants, setShowVariants] = useState(false);
  const locale = useFormatLocale();
  const fileVariants = photoDetail.file_variants || [];
  const nonMainVariants = fileVariants.filter(v => !v.is_main);
  const hasVariants = nonMainVariants.length > 0;
  const firstImagePath = photoDetail.image_path?.[0];
  const fileName = firstImagePath !== undefined ? fileNameOf(firstImagePath) : t("exif.unknownFilename");
  const format = firstImagePath !== undefined ? fileFormat(fileName) : null;

  return (
    <Stack gap="xs" w="100%">
      <Group justify="flex-start" wrap="nowrap" align="flex-start" miw={0}>
        {photoDetail.video ? <Movie {...ROW_ICON} /> : <Photo {...ROW_ICON} />}
        <Box miw={0}>
          {/* Plain text that opens the file: a file name, not a call to action. Two lines, so a
              long camera or stock-site name still reads; the format and category sit under it. */}
          <Anchor
            href={originalHref(photoDetail)}
            target="_blank"
            c="var(--mantine-color-text)"
            underline="hover"
            size="sm"
            fw={500}
            lineClamp={2}
            className={classes.fileName}
            title={fileName}
          >
            {fileName}
          </Anchor>
          <Group gap="xs" mt={2}>
            <Text size="xs" c="dimmed">
              {fileFacts(photoDetail, locale).join(" · ")}
            </Text>
            {hasVariants && (
              <Anchor
                component="button"
                type="button"
                size="xs"
                onClick={() => setShowVariants(!showVariants)}
                style={{ cursor: "pointer" }}
              >
                {showVariants ? t("exif.hideFormats") : t("exif.showFormats", { count: nonMainVariants.length })}
              </Anchor>
            )}
          </Group>
          {/* "JPEG · Photo ⌄", dimmed: the category is the owner's to change (CategoryBadge). */}
          <div className={classes.formatLine}>
            {format && <span>{format}</span>}
            {category}
          </div>
          {!isPublic && <ShowInFolderLink photoId={photoDetail.id} />}
        </Box>
      </Group>

      {/* File variants shown when toggled */}
      {hasVariants && (
        <Collapse expanded={showVariants}>
          <Stack gap={4} ml={TEXT_COLUMN} mt="xs">
            {nonMainVariants.map(variant => {
              const { color, label } = getVariantBadgeProps(variant);
              return (
                <Group key={variant.hash} gap="xs">
                  <Badge size="xs" color={color} variant="filled">
                    {label}
                  </Badge>
                  <Anchor href={mediaUrl.photo(variant.hash)} target="_blank" size="xs" c="dimmed">
                    {variant.filename || fileNameOf(variant.path)}
                  </Anchor>
                </Group>
              );
            })}
          </Stack>
        </Collapse>
      )}
    </Stack>
  );
}

/**
 * The folder (the owner's only) and the labelled rest of the camera's settings,
 * shown under "Show more".
 */
function AdditionalInfoSection({
  folder,
  rows,
  t,
}: {
  folder: string | null;
  rows: React.ComponentProps<typeof DetailsList>["rows"];
  t: TFunction;
}) {
  return (
    <Stack gap="xs">
      <DetailsList rows={rows} />
      {folder !== null && (
        <Group>
          <Text size="xs" c="dimmed">
            {t("exif.filepath")}
          </Text>
          <BreadcrumbPath fullPath={folder} />
        </Group>
      )}
    </Stack>
  );
}

/**
 * Displays duplicate files (multiple files attached to same photo)
 * Note: Duplicate management is now handled through the Duplicates page
 */
function DuplicatesSection({ duplicates, t }: { duplicates: string[]; t: TFunction }) {
  if (duplicates.length === 0) return null;

  return (
    <>
      <Text size="sm" fw={500}>
        {t("exif.duplicates")}
      </Text>
      <Text size="sm" c="dimmed" mb="xs">
        {t("exif.duplicatesManaged")}
      </Text>
      {duplicates.map(element => (
        <Stack key={element}>
          <Group>
            <Text size="xs" c="dimmed">
              {t("exif.filepath")}
            </Text>
            <BreadcrumbPath fullPath={folderOf(element)} />
          </Group>
          <Divider my="sm" />
        </Stack>
      ))}
    </>
  );
}

export function VersionComponent(
  props: Readonly<{
    photoDetail: PhotoType;
    isPublic: boolean;
    /** After the file's format under its name: the owner's category control (CategoryBadge, look "text"). */
    category?: React.ReactNode;
    /** After the camera rows and before "Show more", which then ends the Details: the place. */
    location?: React.ReactNode;
  }>
) {
  const { photoDetail, isPublic, category, location } = props;

  const [showMore, setShowMore] = useState(false);
  const { t } = useTranslation();

  // File variants are the same capture in another format; any other extra path
  // is a copy of the file.
  const fileVariantPaths = new Set((photoDetail.file_variants || []).map(v => v.path));
  const duplicates = photoDetail.image_path.slice(1).filter(path => !fileVariantPaths.has(path));
  const firstImagePath = photoDetail.image_path[0];
  const folder = !isPublic && firstImagePath !== undefined ? folderOf(firstImagePath) : null;
  const locale = useFormatLocale();
  const moreRows = cameraDetails(photoDetail, t, locale).more;
  // No toggle that would open on nothing. The owner always has All metadata (#2277).
  const hasMore = !isPublic || folder !== null || moreRows.length > 0 || duplicates.length > 0;

  return (
    <div>
      <Stack align="flex-start">
        <PhotoInfoSection photoDetail={photoDetail} category={category} isPublic={isPublic} t={t} />
        <CameraInfoSection photoDetail={photoDetail} />
        {location ? <Box w="100%">{location}</Box> : null}
        {/* One link ends the Details: the rest of the facts, and every tag of the file under them. On
            the panel's content edge, like the map above it. */}
        {hasMore && (
          <>
            <Collapse expanded={showMore}>
              <Stack align="flex-start">
                <AdditionalInfoSection folder={folder} rows={moreRows} t={t} />
                {duplicates.length > 0 && <DuplicatesSection duplicates={duplicates} t={t} />}
                {/* The owner's only, as the editors are (#2277). */}
                {!isPublic && <AllMetadataButton photo={photoDetail} variant="link" />}
              </Stack>
            </Collapse>
            <Anchor
              component="button"
              type="button"
              size="xs"
              aria-expanded={showMore}
              onClick={() => setShowMore(!showMore)}
            >
              {showMore ? t("exif.showless") : t("exif.showmore")}
            </Anchor>
          </>
        )}
      </Stack>
    </div>
  );
}
