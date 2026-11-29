import React, { type MouseEvent, type ReactNode } from "react";
import useIsBrowser from "@docusaurus/useIsBrowser";
import { OPERATOR } from "@site/src/data/legal";
import styles from "./styles.module.css";

type Lang = "de" | "en";

const NEEDS_JAVASCRIPT: Record<Lang, string> = {
  de: "(wird mit JavaScript angezeigt)",
  en: "(shown with JavaScript)",
};

function useDecoded(encoded: string): string | null {
  const isBrowser = useIsBrowser();
  return isBrowser ? window.atob(encoded) : null;
}

export function ContactEmail({ lang }: { lang: Lang }): ReactNode {
  const email = useDecoded(OPERATOR.encoded.email);
  if (email === null) {
    return <span>{NEEDS_JAVASCRIPT[lang]}</span>;
  }
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    window.location.href = `mailto:${email}`;
  };
  return (
    <a href="#" onClick={open} className={styles.email}>
      {email}
    </a>
  );
}

export function ContactPhone({ lang }: { lang: Lang }): ReactNode {
  const phone = useDecoded(OPERATOR.encoded.phone);
  if (phone === null) {
    return <span>{NEEDS_JAVASCRIPT[lang]}</span>;
  }
  const call = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    window.location.href = `tel:${phone.replace(/\s/g, "")}`;
  };
  return (
    <a href="#" onClick={call}>
      {phone}
    </a>
  );
}

export function PostalAddress({ lang }: { lang: Lang }): ReactNode {
  const street = useDecoded(OPERATOR.encoded.street);
  const postalCodeAndCity = useDecoded(OPERATOR.encoded.postalCodeAndCity);
  return (
    <address className={styles.address}>
      {OPERATOR.name}
      <br />
      {street === null || postalCodeAndCity === null ? (
        NEEDS_JAVASCRIPT[lang]
      ) : (
        <>
          {street}
          <br />
          {postalCodeAndCity}
        </>
      )}
      <br />
      {OPERATOR.country[lang]}
    </address>
  );
}

export function OperatorName(): ReactNode {
  return <>{OPERATOR.name}</>;
}
