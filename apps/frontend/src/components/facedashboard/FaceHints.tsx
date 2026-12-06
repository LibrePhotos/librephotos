import React from "react";
import { useTranslation } from "react-i18next";
import { FACE_KEYS_HINT_ID, FACE_SELECT_HINT_ID } from "./FaceComponent";

export function FaceHints({ selectMode }: Readonly<{ selectMode: boolean }>) {
  const { t } = useTranslation();
  return (
    <>
      <span id={FACE_KEYS_HINT_ID} hidden>
        {t("facesdashboard.keyshint")}
      </span>
      <span id={FACE_SELECT_HINT_ID} hidden>
        {t(selectMode ? "facesdashboard.selectrangehint" : "facesdashboard.selecthint")}
      </span>
    </>
  );
}
