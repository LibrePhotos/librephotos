const TEXT_INPUTS = new Set(["text", "search", "number", "email", "url", "tel", "password", "date", "time"]);
const CONTROLS =
  'button, input, select, [role="slider"], [role="radio"], [role="switch"], [role="tab"], [role="checkbox"]';
const OWN_KEYS = '[role="menu"], [role="dialog"], [role="listbox"]';
const CONTROL_KEYS = new Set([" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

export function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[role="dialog"]') !== null) return true;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)
    return true;
  return target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type);
}

export function controlOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const control = target.closest(CONTROLS);
  if (!(control instanceof HTMLElement) || typing(control) || control.closest(OWN_KEYS) !== null) return null;
  return control;
}

export function keyBelongsToControl(event: Pick<KeyboardEvent, "key" | "target">): boolean {
  const control = controlOf(event.target);
  return control !== null && CONTROL_KEYS.has(event.key) && control.matches(":focus-visible");
}

export function releaseFocus(target: EventTarget | null, keepPopups = false): void {
  const control = controlOf(target);
  if (keepPopups && control?.hasAttribute("aria-haspopup") === true) return;
  const active = document.activeElement;
  if (control !== null && active instanceof HTMLElement && control.contains(active)) active.blur();
}
