import { MOVIE_MAX_CLIPS, type PigPhoto } from "@librephotos/api-client";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuth";
import { pickedPhotos, type Selected } from "../photolist/photoListSelection";
import { useNewMovie } from "./useNewMovie";

export function ownPhotos(items: readonly PigPhoto[], userId: number | null): PigPhoto[] {
  return items.filter(item => item.owner === undefined || item.owner.id === userId);
}

function refusal(everything: boolean, count: number, t: TFunction): string | false {
  if (everything) return t("movies.pickOneByOne");
  if (count === 0) return t("movies.onlyOwn");
  if (count > MOVIE_MAX_CLIPS) return t("movies.tooMany", { count: MOVIE_MAX_CLIPS });
  return false;
}

export type SelectionNewMovie = Readonly<{ reason: string | false; onClick: () => void }>;

export function useSelectionNewMovie(selected: Selected): SelectionNewMovie {
  const { t } = useTranslation();
  const { userId } = useAuth();
  const newMovie = useNewMovie();
  const own = ownPhotos(pickedPhotos(selected), userId);
  const reason = refusal(selected.kind === "all", own.length, t);
  const onClick = () => {
    if (reason !== false) return;
    if (!newMovie.pending) newMovie.start(own);
  };
  return { reason, onClick };
}
