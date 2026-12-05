const SEARCH_BOX = ".navbar__search";
const SEARCH_INPUT = "navbar__search-input";
const KEYBOARD_FOCUS_MS = 300;

function isSearchInput(node: EventTarget | null): node is HTMLInputElement {
  return node instanceof HTMLInputElement && node.classList.contains(SEARCH_INPUT);
}

function isInsideSearch(node: EventTarget | null): boolean {
  return node instanceof Element && node.closest(SEARCH_BOX) !== null;
}

function movesFocus(event: KeyboardEvent): boolean {
  return event.key === "Tab" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k");
}

export function guardSearchFocus(doc: Document): () => void {
  let wanted = false;
  let focusKeyAt = Number.NEGATIVE_INFINITY;

  const onPointerDown = (event: PointerEvent) => {
    wanted = isInsideSearch(event.target);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!movesFocus(event)) return;
    focusKeyAt = event.timeStamp;
    if (event.key === "Tab" && isSearchInput(doc.activeElement)) wanted = false;
  };
  const onFocusIn = (event: FocusEvent) => {
    const { target } = event;
    if (!isSearchInput(target)) return;
    if (event.timeStamp - focusKeyAt < KEYBOARD_FOCUS_MS) wanted = true;
    if (!wanted) target.blur();
  };

  doc.addEventListener("pointerdown", onPointerDown, true);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("focusin", onFocusIn, true);
  return () => {
    doc.removeEventListener("pointerdown", onPointerDown, true);
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("focusin", onFocusIn, true);
  };
}
