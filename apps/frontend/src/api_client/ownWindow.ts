import { forgetOpenKey, writeOpenKey } from "../util/storage";

const OPEN_KEY = /^#open=([\w.-]+)$/;
const NEW_PASSWORD = /^#password=([\w-]+)\.([\w-]+)$/;

export function takeWindowAddress(): void {
  const { hash, pathname, search } = window.location;
  const key = OPEN_KEY.exec(hash)?.[1];
  if (key !== undefined) {
    writeOpenKey(key);
    window.history.replaceState(window.history.state, "", pathname + search);
    return;
  }
  const [, uid, token] = NEW_PASSWORD.exec(hash) ?? [];
  if (uid === undefined || token === undefined) return;
  forgetOpenKey();
  window.history.replaceState(window.history.state, "", `/password-reset/confirm/${uid}/${token}?program=true`);
}
