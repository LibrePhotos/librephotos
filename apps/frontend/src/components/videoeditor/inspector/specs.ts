import type { SliderSpec } from "@librephotos/photo-editor/controls/sliderSpec";

const spec = (min: number, max: number, origin: number, step: number, decimals: number): SliderSpec => ({
  min,
  max,
  origin,
  step,
  decimals,
  bipolar: false,
});

export const VOLUME_SPEC = spec(0, 200, 100, 1, 0);
export const PHOTO_SECONDS_SPEC = spec(0.5, 30, 3, 0.1, 1);
export const TITLE_SECONDS_SPEC = spec(0.5, 30, 3, 0.1, 1);
export const DISSOLVE_SPEC = spec(0, 2, 0.5, 0.1, 1);
export const MUSIC_VOLUME_SPEC = spec(0, 200, 60, 1, 0);
