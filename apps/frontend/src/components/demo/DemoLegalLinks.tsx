import { Group } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import { IMPRESSUM_LINK, PRIVACY_POLICY_LINK } from "../../uiConstants";
import classes from "./DemoLegalLinks.module.css";
import { useDemoSite } from "./useDemoSite";

type Props = Readonly<{
  justify?: "center" | "flex-start";
}>;

export function DemoLegalLinks({ justify = "center" }: Props): React.ReactNode {
  const { t } = useTranslation();
  const demo = useDemoSite();
  if (!demo) return null;
  return (
    <Group component="nav" aria-label={t("demoSite.legalLinks")} gap="md" justify={justify} className={classes.links}>
      <a href={IMPRESSUM_LINK} target="_blank" rel="noreferrer" className={classes.link}>
        {t("demoSite.impressum")}
      </a>
      <a href={PRIVACY_POLICY_LINK} target="_blank" rel="noreferrer" className={classes.link}>
        {t("demoSite.privacy")}
      </a>
    </Group>
  );
}
