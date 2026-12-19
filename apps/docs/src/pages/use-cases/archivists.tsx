import React, { type ReactNode } from "react";
import en from "@site/src/content/use-cases/en/archivists";
import de from "@site/src/content/use-cases/de/archivists";
import fr from "@site/src/content/use-cases/fr/archivists";
import { useLocalized } from "@site/src/i18n/useLocalized";
import UseCasePage from "./_shared/UseCasePage";

export default function Archivists(): ReactNode {
  return <UseCasePage useCase={useLocalized({ en, de, fr })} />;
}
