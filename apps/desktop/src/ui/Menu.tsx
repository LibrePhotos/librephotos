import { IconChevronLeft, IconChevronRight, IconDots, type Icon } from "@tabler/icons-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "./IconButton";

export type MenuItem = {
  icon?: Icon;
  label: string;
  shortcut?: string;
  onSelect(): void;
  disabled?: boolean;
  danger?: boolean;
  className?: string;
  submenu?: MenuItem[];
  testId?: string;
};

type Props = {
  label: string;
  groups: MenuItem[][];
  icon?: Icon;
  align?: "start" | "end";
  triggerClassName?: string;
  heading?: string;
  disabled?: boolean;
  face?: ReactNode;
  header?: ReactNode;
  onOpen?(): void;
};

const MAIN_ITEMS = "[role=menuitem]:not(.submenu [role=menuitem]):not(:disabled)";
const SUB_ITEMS = ".submenu [role=menuitem]:not(:disabled)";

export function Menu({
  label,
  groups,
  icon = IconDots,
  align = "end",
  triggerClassName,
  heading,
  disabled,
  face,
  header,
  onOpen,
}: Props) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<string | null>(null);
  subRef.current = sub;

  useEffect(() => {
    if (!open) {
      setSub(null);
      return;
    }
    const query = (selector: string) =>
      [...(menuRef.current?.querySelectorAll<HTMLButtonElement>(selector) ?? [])].filter(b => b.offsetParent !== null);
    const inSub = () => document.activeElement instanceof Element && document.activeElement.closest(".submenu") !== null;
    const subTrigger = () => menuRef.current?.querySelector<HTMLButtonElement>("[aria-expanded=true]") ?? null;
    const close = (refocus: boolean) => {
      setOpen(false);
      if (refocus) buttonRef.current?.focus();
    };
    const closeSub = () => {
      const trigger = subTrigger();
      setSub(null);
      trigger?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        e.stopPropagation();
        if (e.key === "Escape") e.preventDefault();
        if (e.key === "Escape" && subRef.current !== null) closeSub();
        else close(e.key === "Escape");
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.stopPropagation();
        return;
      }
      if (e.key === "ArrowLeft" && inSub()) {
        e.stopPropagation();
        e.preventDefault();
        closeSub();
        return;
      }
      if (e.key === "ArrowRight" && !inSub()) {
        const active = document.activeElement;
        if (active instanceof HTMLButtonElement && active.getAttribute("aria-haspopup") === "menu") {
          e.stopPropagation();
          e.preventDefault();
          active.click();
        }
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      const buttons = query(inSub() ? SUB_ITEMS : MAIN_ITEMS);
      if (buttons.length === 0) return;
      const at = buttons.findIndex(b => b === document.activeElement);
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? buttons.length - 1
            : (at + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    };
    const onBlur = () => close(false);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    query(MAIN_ITEMS)[0]?.focus();
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [open]);

  useEffect(() => {
    if (sub === null) return;
    menuRef.current?.querySelector<HTMLButtonElement>(SUB_ITEMS)?.focus();
  }, [sub]);

  const choose = (onSelect: () => void) => {
    setOpen(false);
    buttonRef.current?.focus();
    onSelect();
  };

  const Chevron = align === "end" ? IconChevronLeft : IconChevronRight;

  const item = ({
    icon: I,
    label: itemLabel,
    shortcut,
    onSelect,
    disabled: off,
    danger,
    className,
    submenu,
    testId,
  }: MenuItem) => (
    <div key={itemLabel} className={submenu ? `submenu-root${className ? ` ${className}` : ""}` : className}>
      <button
        type="button"
        role="menuitem"
        className={`menu-item${danger ? " danger" : ""}`}
        disabled={off}
        aria-keyshortcuts={shortcut}
        aria-haspopup={submenu ? "menu" : undefined}
        aria-expanded={submenu ? sub === itemLabel : undefined}
        data-testid={testId}
        onPointerEnter={submenu || sub !== null ? () => setSub(submenu ? itemLabel : null) : undefined}
        onClick={() => (submenu ? setSub(s => (s === itemLabel ? null : itemLabel)) : choose(onSelect))}
      >
        {I ? <I size={18} stroke={1.75} aria-hidden="true" /> : <span className="menu-icon-space" aria-hidden="true" />}
        <span className="menu-label">{itemLabel}</span>
        {shortcut && <span className="menu-shortcut">{shortcut}</span>}
        {submenu && <Chevron className="menu-chevron" size={16} stroke={1.75} aria-hidden="true" />}
      </button>
      {submenu && sub === itemLabel && (
        <div className={`menu submenu lp-app-scheme${align === "start" ? " start" : ""}`} role="menu" aria-label={itemLabel}>
          {submenu.map(s => (
            <div key={s.label} className={s.className}>
              <button
                type="button"
                role="menuitem"
                className={`menu-item${s.danger ? " danger" : ""}`}
                disabled={s.disabled}
                data-testid={s.testId}
                onClick={() => choose(s.onSelect)}
              >
                {s.icon && <s.icon size={18} stroke={1.75} aria-hidden="true" />}
                <span className="menu-label">{s.label}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="menu-root" ref={rootRef}>
      <IconButton
        ref={buttonRef}
        icon={icon}
        label={label}
        pressed={open}
        noTip={open}
        tipEnd={align === "end"}
        className={triggerClassName}
        disabled={disabled}
        face={face}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(o => !o);
        }}
      />
      {open && (
        <div ref={menuRef} className={`menu lp-app-scheme${align === "start" ? " start" : ""}`} role="menu" aria-label={label}>
          {heading && <div className="menu-heading">{heading}</div>}
          {header && <div className="menu-header">{header}</div>}
          {groups.map((group, g) => (
            <div key={g} className="menu-group" role="group">
              {g > 0 && <div className="menu-sep" role="separator" />}
              {group.map(item)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
