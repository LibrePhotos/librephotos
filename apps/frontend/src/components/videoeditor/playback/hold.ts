const HAVE_CURRENT_DATA = 2;

export type HoldLayer = Readonly<{
  element: HTMLCanvasElement;
  capture: (layers: readonly HTMLElement[]) => void;
  clear: () => void;
  show: (visible: boolean) => void;
}>;

type Picture = Readonly<{ source: CanvasImageSource; width: number; height: number }>;

function pictureOf(element: HTMLElement): Picture | null {
  if (element.style.visibility !== "visible") return null;
  if (element instanceof HTMLVideoElement) {
    if (element.readyState < HAVE_CURRENT_DATA || element.videoWidth === 0) return null;
    return { source: element, width: element.videoWidth, height: element.videoHeight };
  }
  if (element instanceof HTMLImageElement) {
    if (!element.complete || element.naturalWidth === 0) return null;
    return { source: element, width: element.naturalWidth, height: element.naturalHeight };
  }
  return null;
}

function placed(picture: Picture, width: number, height: number, cover: boolean) {
  const scale = (cover ? Math.max : Math.min)(width / picture.width, height / picture.height);
  const w = picture.width * scale;
  const h = picture.height * scale;
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

export function createHoldLayer(canvas: HTMLCanvasElement): HoldLayer {
  const style = canvas.style;
  style.position = "absolute";
  style.inset = "0";
  style.width = "100%";
  style.height = "100%";
  style.zIndex = "0";
  style.visibility = "hidden";
  style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  let held = false;

  const capture = (layers: readonly HTMLElement[]) => {
    const pictures = layers
      .map(element => ({ element, picture: pictureOf(element) }))
      .filter(entry => entry.picture !== null)
      .sort((a, b) => Number(a.element.style.zIndex) - Number(b.element.style.zIndex));
    if (pictures.length === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round((canvas.parentElement?.clientWidth ?? canvas.clientWidth) * ratio);
    const height = Math.round((canvas.parentElement?.clientHeight ?? canvas.clientHeight) * ratio);
    if (width === 0 || height === 0) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = canvas.getContext("2d");
    if (context === null) return;
    context.globalAlpha = 1;
    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
    for (const { element, picture } of pictures) {
      if (picture === null) continue;
      const box = placed(picture, width, height, element.style.objectFit === "cover");
      context.globalAlpha = Number(element.style.opacity || "1");
      context.drawImage(picture.source, box.x, box.y, box.w, box.h);
    }
    context.globalAlpha = 1;
    held = true;
  };

  return {
    element: canvas,
    capture,
    clear: () => {
      held = false;
      style.visibility = "hidden";
    },
    show: visible => {
      style.visibility = visible && held ? "visible" : "hidden";
    },
  };
}
