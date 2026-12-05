import React, { type ReactNode } from "react";
import en from "@site/src/content/use-cases/en/photographers";
import { useLocalized } from "@site/src/i18n/useLocalized";
import UseCasePage from "./_shared/UseCasePage";

export default function Photographers(): ReactNode {
  return <UseCasePage useCase={useLocalized({ en })} />;
}
