import { mmToPt, type Box } from "../layout/sizes";
import type { PageDrawing } from "./page";
import { pdfNumber as n, type PdfRect } from "./writer";

export type Placed = Readonly<{ name: string; box: Box; frame: Box | null; radius: number }>;

const KAPPA = 0.5523;

export function roundedPath(box: Box, radius: number): string {
  const r = Math.max(0, Math.min(radius, box.w / 2, box.h / 2));
  const { x, y, w, h } = box;
  if (r === 0) return `${n(x)} ${n(y)} ${n(w)} ${n(h)} re`;
  const c = r * (1 - KAPPA);
  return [
    `${n(x + r)} ${n(y)} m`,
    `${n(x + w - r)} ${n(y)} l`,
    `${n(x + w - c)} ${n(y)} ${n(x + w)} ${n(y + c)} ${n(x + w)} ${n(y + r)} c`,
    `${n(x + w)} ${n(y + h - r)} l`,
    `${n(x + w)} ${n(y + h - c)} ${n(x + w - c)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)} c`,
    `${n(x + r)} ${n(y + h)} l`,
    `${n(x + c)} ${n(y + h)} ${n(x)} ${n(y + h - c)} ${n(x)} ${n(y + h - r)} c`,
    `${n(x)} ${n(y + r)} l`,
    `${n(x)} ${n(y + c)} ${n(x + c)} ${n(y)} ${n(x + r)} ${n(y)} c`,
    "h",
  ].join("\n");
}

function pdfColour(colour: string): string {
  const value = Number.parseInt(colour.slice(1), 16);
  const channel = (shift: number) => n(((value >> shift) & 255) / 255);
  return `${channel(16)} ${channel(8)} ${channel(0)}`;
}

function mmSpace(drawing: PageDrawing): string {
  const k = mmToPt(1);
  return `${n(k)} 0 0 ${n(-k)} ${n(drawing.slug * k)} ${n((drawing.size.h + drawing.slug) * k)} cm`;
}

const MARK_WIDTH_MM = 0.1;

export function pageContent(drawing: PageDrawing, placed: readonly Placed[]): string {
  const { clip } = drawing;
  const lines = ["q", mmSpace(drawing)];
  lines.push(`${pdfColour(drawing.background)} rg`, `${n(clip.x)} ${n(clip.y)} ${n(clip.w)} ${n(clip.h)} re f`);
  lines.push(`${n(clip.x)} ${n(clip.y)} ${n(clip.w)} ${n(clip.h)} re W n`);
  for (const image of placed) {
    const { box } = image;
    lines.push("q");
    if (image.frame !== null) lines.push(roundedPath(image.frame, image.radius), "W n");
    lines.push(`${n(box.w)} 0 0 ${n(-box.h)} ${n(box.x)} ${n(box.y + box.h)} cm`, `/${image.name} Do`, "Q");
  }
  lines.push("Q");
  if (drawing.marks.length > 0) {
    lines.push("q", mmSpace(drawing), "0 0 0 RG", `${n(MARK_WIDTH_MM)} w`);
    for (const mark of drawing.marks) lines.push(`${n(mark.x1)} ${n(mark.y1)} m ${n(mark.x2)} ${n(mark.y2)} l S`);
    lines.push("Q");
  }
  return `${lines.join("\n")}\n`;
}

export function pageBoxes(drawing: PageDrawing): Readonly<{ media: PdfRect; trim: PdfRect; bleed: PdfRect }> {
  const k = mmToPt(1);
  const { slug, size, bleed } = drawing;
  const pt = (box: Box): PdfRect => [
    (box.x + slug) * k,
    (size.h + slug - box.y - box.h) * k,
    (box.x + slug + box.w) * k,
    (size.h + slug - box.y) * k,
  ];
  return {
    media: pt({ x: -slug, y: -slug, w: size.w + 2 * slug, h: size.h + 2 * slug }),
    trim: pt({ x: 0, y: 0, w: size.w, h: size.h }),
    bleed: pt(bleed),
  };
}
