import React, { type ReactNode } from "react";
import en from "@site/src/content/use-cases/en/self-hosters";
import de from "@site/src/content/use-cases/de/self-hosters";
import fr from "@site/src/content/use-cases/fr/self-hosters";
import { useLocalized } from "@site/src/i18n/useLocalized";
import UseCasePage from "./_shared/UseCasePage";

export default function SelfHosters(): ReactNode {
  return <UseCasePage useCase={useLocalized({ en, de, fr })} />;
}
