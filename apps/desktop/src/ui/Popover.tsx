import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import "./controls.css";

export type PopoverTrigger = {
  open: boolean;
  toggle(): void;
  ref: RefObject<HTMLButtonElement | null>;
};

export function Popover({
  label,
  trigger,
  children,
  width = 320,
  role = "dialog",
  align = "end",
  testId,
}: {
  label: string;
  trigger(t: PopoverTrigger): ReactNode;
  children(close: () => void): ReactNode;
  width?: number;
  role?: "dialog" | "menu";
  align?: "start" | "end";
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    const onBlur = () => setOpen(false);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    panelRef.current?.querySelector<HTMLElement>("[aria-checked='true'], button:not(:disabled), input:not(:disabled)")?.focus();
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [open, close]);

  return (
    <div className="menu-root" ref={rootRef}>
      {trigger({ open, toggle: () => setOpen(o => !o), ref: buttonRef })}
      {open && (
        <div
          ref={panelRef}
          className={`menu popover lp-app-scheme${align === "start" ? " start" : ""}`}
          role={role}
          aria-label={label}
          style={{ width }}
          data-testid={testId}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
