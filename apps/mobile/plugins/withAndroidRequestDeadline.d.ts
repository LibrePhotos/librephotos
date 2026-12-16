export type MainApplicationMod = { contents: string; language: string };

export const REQUEST_IDLE_MINUTES: number;
export const COMPLETE_IDLE_MINUTES: number;
export const COMPLETE_PATH: string;

export function applyAndroidRequestDeadline(modResults: MainApplicationMod): MainApplicationMod;

export default function withAndroidRequestDeadline(config: unknown): unknown;
