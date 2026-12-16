type MessageHandler = Readonly<{ postMessage: (message: string) => void }>;

declare global {
  var webkit: Readonly<{ messageHandlers?: Readonly<{ librephotosPasswords?: MessageHandler }> }> | undefined;
}

const macWindow = () => window.webkit?.messageHandlers?.librephotosPasswords;

export const canOpenSavedPasswords = (): boolean => macWindow() !== undefined;

export function openSavedPasswords(field: HTMLInputElement): void {
  field.focus();
  macWindow()?.postMessage("open");
}
