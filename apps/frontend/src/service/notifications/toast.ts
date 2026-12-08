import { hideNotification, showNotification, updateNotification } from "@mantine/notifications";
import { IconAlertCircle, IconAlertTriangle, IconCheck, IconInfoCircle } from "@tabler/icons-react";
import type { Icon } from "@tabler/icons-react";
import { createElement } from "react";
import type { ReactNode } from "react";
import i18n from "../../i18n";
import classes from "../../theme/notificationsTheme.module.css";
import { SAVE_TIMEOUT_MS, settleWithin } from "../../util/settleWithin";
import { ToastWithUndo } from "./ToastWithUndo";

/** The optional parts of a toast. A second toast with the same `id` is ignored while the first one is up. */
export type ToastOptions = {
  title?: string;
  id?: string;
  /** Milliseconds, or false to keep the toast until it is closed. The app default is 3 s. */
  autoClose?: number | false;
};

type ToastKind = "success" | "info" | "warning" | "error";

/**
 * The only place a toast gets its colour and icon: teal and a check for done, orange and a
 * triangle for a heads-up, red and a circle for a failure (the tinted circle and the shades are in
 * theme/notificationsTheme.module.css). Everything else in the app goes through `notification`
 * (service/notifications), never @mantine/notifications directly; the lint config bans that import.
 */
const LOOKS: Record<ToastKind, { color: string; icon: Icon; className: string | undefined }> = {
  success: { color: "green", icon: IconCheck, className: classes.success },
  info: { color: "gray", icon: IconInfoCircle, className: classes.info },
  warning: { color: "orange", icon: IconAlertTriangle, className: classes.warning },
  error: { color: "red", icon: IconAlertCircle, className: classes.error },
};

/** The colour, icon and accent class of a toast of this kind. */
function lookOf(kind: ToastKind) {
  const { color, icon, className } = LOOKS[kind];
  return { color, className, icon: createElement(icon, { size: 18, stroke: 2, "aria-hidden": true }) };
}

function show(kind: ToastKind, message: ReactNode, { title, id, autoClose }: ToastOptions = {}): void {
  showNotification({ ...lookOf(kind), message, title, id, autoClose });
}

type CountedToast = {
  total: number;
  extra: number;
  repeats: number;
  held: boolean;
  undos: ReadonlyArray<() => Promise<unknown>>;
};

/** The counted toasts on screen, by id. */
const countedToasts = new Map<string, CountedToast>();

/** How long a toast with an Undo button stays: long enough to notice the slip and reach it. */
const UNDO_TOAST_MS = 8000;

/** The options of a counted toast. */
type CountedToastOptions = Omit<ToastOptions, "id"> & {
  /**
   * Puts back what this toast reports (#127). With one, the toast gets an Undo button and stays
   * 8 s. A repeat adds its own undo, and Undo runs them all, the latest first.
   */
  undo?: () => Promise<unknown>;
  /** A second number the toast adds up and passes to its message, e.g. the twins labelled along (#2754). */
  extra?: number;
};

/**
 * A success toast that adds up: while one with this id is on screen, a repeat raises the number it
 * shows instead of stacking another toast, so confirming faces one by one says "3 faces" once.
 */
function successCounted(
  id: string,
  count: number,
  message: (total: number, extra: number) => ReactNode,
  { title, autoClose, undo, extra = 0 }: CountedToastOptions = {}
): void {
  const key = undo ? `${id}${WITH_UNDO}` : id;
  const shown = countedToasts.get(key);
  const counted: CountedToast = shown ?? { total: 0, extra: 0, repeats: 0, held: false, undos: [] };
  counted.total += count;
  counted.extra += extra;
  if (shown) counted.repeats += 1;
  if (undo) counted.undos = [...counted.undos, undo];
  countedToasts.set(key, counted);

  const text = message(counted.total, counted.extra);
  const onUndo = () => undoCounted(key, counted);
  const onHold = (held: boolean) => {
    counted.held = held;
    if (countedToasts.get(key) === counted) updateNotification(content());
  };
  const content = () => ({
    ...lookOf("success"),
    id: key,
    title,
    message: undo ? createElement(ToastWithUndo, { message: text, onUndo, onHold }) : text,
    autoClose: undo ? undoAutoClose(counted, autoClose ?? UNDO_TOAST_MS) : autoClose,
  });
  if (shown) updateNotification(content());
  else showNotification({ ...content(), onClose: () => countedToasts.delete(key) });
}

const WITH_UNDO = "-undo";

function undoAutoClose({ held, repeats }: CountedToast, ms: number | false): number | false {
  if (held || ms === false) return false;
  return ms + (repeats % 2);
}

function undoCounted(key: string, counted: CountedToast): void {
  const { undos } = counted;
  counted.undos = [];
  if (countedToasts.get(key) === counted) {
    countedToasts.delete(key);
    hideNotification(key);
  }
  void undoInTurn([...undos].reverse());
}

async function undoInTurn(undos: ReadonlyArray<() => Promise<unknown>>): Promise<void> {
  for (const undo of undos) {
    const answered = undo().then(
      () => true,
      () => true
    );
    if (!(await settleWithin(answered, SAVE_TIMEOUT_MS, false))) {
      show("warning", i18n.t("toasts.undounconfirmed"), { id: "undo-unconfirmed", autoClose: UNDO_TOAST_MS });
    }
  }
}

function saveUnconfirmed() {
  show("warning", i18n.t("toasts.saveunconfirmed"), { id: "save-unconfirmed" });
}

export const toast = {
  saveUnconfirmed,
  success: (message: ReactNode, options?: ToastOptions) => show("success", message, options),
  info: (message: ReactNode, options?: ToastOptions) => show("info", message, options),
  warning: (message: ReactNode, options?: ToastOptions) => show("warning", message, options),
  error: (message: ReactNode, options?: ToastOptions) => show("error", message, options),
  successCounted,
  hide: (id: string) => {
    hideNotification(id);
  },
};
