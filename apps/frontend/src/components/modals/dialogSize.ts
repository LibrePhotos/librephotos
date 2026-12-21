/**
 * The three dialog widths (review r6 #11), so dialogs of one kind are one width: `sm` a confirmation
 * or a one-field form, `md` a form or a picker with a list, `lg` a long read or a wide picker.
 */
export const DIALOG_SIZE = { sm: 400, md: 520, lg: 640 } as const;

export const DIALOG_Z_INDEX = 1500;

export const DIALOG_POPOVER_Z_INDEX = DIALOG_Z_INDEX + 1;
