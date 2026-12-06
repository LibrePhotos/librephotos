const SEARCH_BOX = ".navbar__search";
const SEARCH_INPUT = "navbar__search-input";

function isSearchInput(node: EventTarget | null): node is HTMLInputElement {
  return node instanceof HTMLInputElement && node.classList.contains(SEARCH_INPUT);
}

function isInsideSearch(node: EventTarget | null): boolean {
  return node instanceof Element && node.closest(SEARCH_BOX) !== null;
}

function isWrappedByAutocomplete(input: Element): boolean {
  return input.parentElement !== null && !input.parentElement.matches(SEARCH_BOX);
}

function searchIsReady(doc: Document): boolean {
  const input = doc.querySelector(`input.${SEARCH_INPUT}`);
  return input === null || isWrappedByAutocomplete(input);
}

export function guardSearchFocus(doc: Document): () => void {
  let leftWhileLoading = false;

  const onPointerDown = (event: PointerEvent) => {
    leftWhileLoading = !isInsideSearch(event.target) && !searchIsReady(doc);
  };
  const onFocusIn = (event: FocusEvent) => {
    const { target } = event;
    if (!isSearchInput(target)) return;
    const refocusAfterLoad = leftWhileLoading && isWrappedByAutocomplete(target);
    leftWhileLoading = false;
    if (refocusAfterLoad) target.blur();
  };
  const searchBecameReady = new MutationObserver(() => {
    if (searchIsReady(doc)) leftWhileLoading = false;
  });

  doc.addEventListener("pointerdown", onPointerDown, true);
  doc.addEventListener("focusin", onFocusIn, true);
  searchBecameReady.observe(doc.body, { childList: true, subtree: true });
  return () => {
    doc.removeEventListener("pointerdown", onPointerDown, true);
    doc.removeEventListener("focusin", onFocusIn, true);
    searchBecameReady.disconnect();
  };
}
