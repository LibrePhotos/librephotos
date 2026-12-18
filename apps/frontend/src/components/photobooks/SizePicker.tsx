import { PHOTO_BOOK_PAGE_MM, PHOTO_BOOK_SIZES, type PhotoBookSize } from "@librephotos/api-client";
import { Radio, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFormatLocale } from "../../hooks/useFormatLocale";
import { sizeDimensions, sizeName } from "./bookSizes";
import classes from "./NewPhotoBook.module.css";

const SHAPE_PX_PER_MM = 0.15;

function shapeStyle(size: PhotoBookSize): React.CSSProperties {
  const [w, h] = PHOTO_BOOK_PAGE_MM[size];
  return { width: Math.round(w * SHAPE_PX_PER_MM), height: Math.round(h * SHAPE_PX_PER_MM) };
}

const isSize = (value: string): value is PhotoBookSize => PHOTO_BOOK_SIZES.some(size => size === value);

type Props = Readonly<{ value: PhotoBookSize; onChange: (size: PhotoBookSize) => void }>;

export function SizePicker({ value, onChange }: Props) {
  const { t } = useTranslation();
  const locale = useFormatLocale();
  return (
    <Radio.Group
      label={t("photoBooks.size")}
      value={value}
      onChange={next => {
        if (isSize(next)) onChange(next);
      }}
    >
      <div className={classes.sizes}>
        {PHOTO_BOOK_SIZES.map(size => (
          <Radio.Card key={size} value={size} className={classes.option}>
            <div className={classes.shapeBox}>
              <div className={classes.shape} style={shapeStyle(size)} />
            </div>
            <Text size="sm" fw={600} ta="center" lh={1.25}>
              {sizeName(size, t)}
            </Text>
            <Text size="xs" c="dimmed" ta="center">
              {sizeDimensions(size, t, locale)}
            </Text>
          </Radio.Card>
        ))}
      </div>
    </Radio.Group>
  );
}
