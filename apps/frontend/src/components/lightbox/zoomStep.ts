import { createContext } from "react";

export type ZoomStep = (direction: 1 | -1) => void;

export const ZoomStepContext = createContext<ZoomStep | null>(null);
