export const SESSION_HOLD_TIMEOUT_MS = 60_000;

export type SessionHold = { readonly abandoned: boolean };

let holds = 0;
let renewals = 0;
let abandonments = 0;
let gate: { opened: Promise<void>; open: () => void } | null = null;

export function isSessionHeld(): boolean {
  return holds > 0;
}

export function isSessionRenewing(): boolean {
  return renewals > 0;
}

export function waitForSession(): Promise<void> {
  return gate?.opened ?? Promise.resolve();
}

function closeGate(): void {
  if (gate) return;
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  gate = { opened, open };
}

function openGateIfFree(): void {
  if (holds > 0 || !gate) return;
  const { open } = gate;
  gate = null;
  open();
}

export function abandonSessionHolds(): void {
  abandonments += 1;
  holds = 0;
  renewals = 0;
  openGateIfFree();
}

export async function holdSessionWhile<T>(
  work: (hold: SessionHold) => Promise<T>,
  timeoutMs = SESSION_HOLD_TIMEOUT_MS
): Promise<T> {
  const startedIn = abandonments;
  const hold: SessionHold = {
    get abandoned() {
      return abandonments !== startedIn;
    },
  };
  holds += 1;
  renewals += 1;
  closeGate();
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    if (!hold.abandoned) holds -= 1;
    openGateIfFree();
  };
  const timer = setTimeout(release, timeoutMs);
  try {
    return await work(hold);
  } finally {
    clearTimeout(timer);
    release();
    if (!hold.abandoned) renewals -= 1;
  }
}
