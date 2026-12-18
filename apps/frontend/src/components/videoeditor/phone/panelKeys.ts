type PanelKey = Readonly<{ key: string; preventDefault: () => void }>;

export function closeOnEscape(onDone: () => void): (event: PanelKey) => void {
  return event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    onDone();
  };
}
