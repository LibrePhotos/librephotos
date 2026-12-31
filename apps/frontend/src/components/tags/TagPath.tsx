import type { TagAncestor } from "@librephotos/api-client";
import { Anchor, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslation } from "react-i18next";
import classes from "./TagPath.module.css";

type Props = Readonly<{ ancestors: readonly TagAncestor[]; name: string }>;

export function TagPath({ ancestors, name }: Props) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("tagalbum.path")}>
      <ol className={classes.path}>
        <li className={classes.step}>
          <Anchor size="sm" className={classes.link} renderRoot={props => <Link to="/album/tags" {...props} />}>
            {t("tags")}
          </Anchor>
        </li>
        {ancestors.map(step => (
          <li key={step.id} className={classes.step}>
            <Anchor
              size="sm"
              className={classes.link}
              renderRoot={props => <Link to="/album/tags/$id" params={{ id: String(step.id) }} {...props} />}
            >
              {step.name}
            </Anchor>
          </li>
        ))}
        <li className={classes.step}>
          <Text span size="sm" c="dimmed" aria-current="page">
            {name}
          </Text>
        </li>
      </ol>
    </nav>
  );
}
