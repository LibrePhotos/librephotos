import { Radio, Text } from "@mantine/core";
import React from "react";
import { useTranslation } from "react-i18next";
import type { Density } from "../photobook/layout/fillGroups";
import { layoutsFor } from "../photobook/layout/layouts";
import { DENSITIES } from "./newBookForm";
import classes from "./NewPhotoBook.module.css";

const PAGE = { w: 40, h: 40 };
const COUNTS: Readonly<Record<Density, readonly [number, number]>> = {
  airy: [1, 2],
  balanced: [2, 3],
  dense: [4, 6],
};

function MiniPage({ count, x }: Readonly<{ count: number; x: number }>) {
  const layout = layoutsFor(count, PAGE, 3, 2)[count === 1 ? 1 : 0];
  return (
    <g transform={`translate(${x} 0)`}>
      <rect className={classes.miniPaper} width={PAGE.w} height={PAGE.h} rx={1.5} />
      {layout?.frames.map(frame => (
        <rect
          key={`${frame.x}-${frame.y}`}
          className={classes.miniFrame}
          x={frame.x}
          y={frame.y}
          width={frame.w}
          height={frame.h}
          rx={0.8}
        />
      ))}
    </g>
  );
}

function Diagram({ density }: Readonly<{ density: Density }>) {
  const [left, right] = COUNTS[density];
  return (
    <svg className={classes.diagram} viewBox={`0 0 ${PAGE.w * 2 + 2} ${PAGE.h}`} aria-hidden>
      <MiniPage count={left} x={0} />
      <MiniPage count={right} x={PAGE.w + 2} />
    </svg>
  );
}

function densityName(density: Density, t: (key: string) => string): string {
  switch (density) {
    case "airy":
      return t("photoBooks.density.airy");
    case "balanced":
      return t("photoBooks.density.balanced");
    case "dense":
      return t("photoBooks.density.dense");
  }
}

function densityRange(density: Density, t: (key: string) => string): string {
  switch (density) {
    case "airy":
      return t("photoBooks.density.airyRange");
    case "balanced":
      return t("photoBooks.density.balancedRange");
    case "dense":
      return t("photoBooks.density.denseRange");
  }
}

const isDensity = (value: string): value is Density => DENSITIES.some(density => density === value);

type Props = Readonly<{ value: Density; onChange: (density: Density) => void }>;

export function DensityPicker({ value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <Radio.Group
      label={t("photoBooks.perPage")}
      value={value}
      onChange={next => {
        if (isDensity(next)) onChange(next);
      }}
    >
      <div className={classes.densities}>
        {DENSITIES.map(density => (
          <Radio.Card key={density} value={density} className={classes.densityOption}>
            <Diagram density={density} />
            <div>
              <Text size="sm" fw={600} lh={1.25}>
                {densityName(density, t)}
              </Text>
              <Text size="xs" c="dimmed">
                {densityRange(density, t)}
              </Text>
            </div>
          </Radio.Card>
        ))}
      </div>
    </Radio.Group>
  );
}
