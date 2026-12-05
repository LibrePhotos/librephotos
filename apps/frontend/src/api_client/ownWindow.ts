import { forgetOpenKey, writeOpenKey, writeWindowReset } from "../util/storage";

const OPEN_KEY = /^#open=([\w.-]+)$/;
const NEW_PASSWORD = /^#password=([\w-]+\.[\w-]+)$/;

export function takeWindowAddress(): void {
  const { hash, pathname, search } = window.location;
  const key = OPEN_KEY.exec(hash)?.[1];
  if (key !== undefined) {
    writeOpenKey(key);
    window.history.replaceState(window.history.state, "", pathname + search);
    return;
  }
  const reset = NEW_PASSWORD.exec(hash)?.[1];
  if (reset === undefined) return;
  forgetOpenKey();
  writeWindowReset(reset);
  window.history.replaceState(window.history.state, "", "/password-reset/program");
}
