import React from "react";
import type { Goal } from "@site/src/data/whichProgram";
import styles from "./styles.module.css";

const SWATCHES = ["#7fa7e0", "#f0b35a", "#6fb39a", "#d98a7a", "#9db7dd", "#e3cf7a"];

type GridProps = { x: number; y: number; columns: number; rows: number; size: number; gap: number };

function PhotoGrid({ x, y, columns, rows, size, gap }: GridProps) {
  const cells = Array.from({ length: columns * rows }, (_, index) => index);
  return (
    <>
      {cells.map((index) => (
        <rect
          key={index}
          x={x + (index % columns) * (size + gap)}
          y={y + Math.floor(index / columns) * (size + gap)}
          width={size}
          height={size}
          rx="3"
          fill={SWATCHES[(index + Math.floor(index / columns) * 2) % SWATCHES.length]}
        />
      ))}
    </>
  );
}

function Laptop() {
  return (
    <>
      <rect x="30" y="4" width="180" height="116" rx="10" className={styles.artDevice} />
      <rect x="38" y="12" width="164" height="100" rx="4" className={styles.artScreen} />
      <rect x="6" y="124" width="228" height="11" rx="5.5" className={styles.artBase} />
    </>
  );
}

export function FindArt() {
  return (
    <svg viewBox="0 0 240 140" className={styles.art} aria-hidden="true" focusable="false">
      <Laptop />
      <rect x="50" y="20" width="140" height="18" rx="9" className={styles.artField} />
      <circle cx="61" cy="28.5" r="3.5" fill="none" strokeWidth="1.6" className={styles.artLine} />
      <path d="m63.6 31.2 2.8 2.8M73 29h44" strokeWidth="1.6" strokeLinecap="round" className={styles.artLine} />
      <PhotoGrid x={50} y={46} columns={5} rows={2} size={24} gap={5} />
    </svg>
  );
}

export function LookArt() {
  return (
    <svg viewBox="0 0 240 140" className={styles.art} aria-hidden="true" focusable="false">
      <Laptop />
      <rect x="38" y="12" width="164" height="100" rx="4" fill="#9fc3ee" />
      <circle cx="168" cy="36" r="10" fill="#ffd66e" />
      <path d="M38 108V90l44-36 36 30 24-18 60 34v8a4 4 0 0 1-4 4H42a4 4 0 0 1-4-4z" fill="#4f8f78" />
    </svg>
  );
}

export function ShareArt() {
  return (
    <svg viewBox="0 0 240 140" className={styles.art} aria-hidden="true" focusable="false">
      <rect x="84" y="3" width="72" height="134" rx="11" className={styles.artDevice} />
      <rect x="90" y="12" width="60" height="116" rx="5" className={styles.artScreen} />
      <PhotoGrid x={95} y={18} columns={2} rows={4} size={22.5} gap={5} />
    </svg>
  );
}

export const GOAL_ART: Record<Goal, () => React.JSX.Element> = { find: FindArt, look: LookArt, share: ShareArt };
