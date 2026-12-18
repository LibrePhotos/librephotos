import type { PhotoBookSummary } from "@librephotos/api-client";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { PhotoBookCard } from "./PhotoBookCard";
import cardClasses from "./PhotoBookCard.module.css";
import classes from "./PhotoBookGrid.module.css";

type Props = Readonly<{
  books: readonly PhotoBookSummary[];
  onNew: () => void;
  onRename: (book: PhotoBookSummary) => void;
  onDuplicate: (book: PhotoBookSummary) => void;
  onDelete: (book: PhotoBookSummary) => void;
}>;

export function PhotoBookGrid({ books, onNew, onRename, onDuplicate, onDelete }: Props) {
  const { t } = useTranslation();
  return (
    <ul className={classes.grid}>
      {books.map(book => (
        <li key={book.id} className={classes.cell}>
          <PhotoBookCard book={book} onRename={onRename} onDuplicate={onDuplicate} onDelete={onDelete} />
        </li>
      ))}
      <li className={classes.cell}>
        <button type="button" className={cardClasses.newCard} onClick={onNew}>
          <IconPlus size={24} stroke={1.5} aria-hidden />
          {t("photoBooks.new")}
        </button>
      </li>
    </ul>
  );
}
