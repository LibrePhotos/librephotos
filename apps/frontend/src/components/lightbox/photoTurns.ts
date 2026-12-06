type Step = "sent" | "taken" | "loading";

type Turn = Readonly<{ id: number; degrees: number; step: Step }>;

export type PhotoTurns = Readonly<{
  turns: readonly Turn[];
  version: number;
  outdated: boolean;
  changedAt: number;
  snapping: boolean;
}>;

type TurnFailure = "refused" | "failed" | "lost";

export type TurnServer = Readonly<{
  send: () => Promise<{ picturePending: boolean }>;
  failureOf: (error: unknown) => TurnFailure;
  shownRevision: number | undefined;
  askRevision: () => Promise<number | undefined>;
  onNewPicture: () => void;
}>;

export const ASK_AGAIN_AFTER_MS = [0, 1_000, 2_000, 4_000, 8_000, 15_000, 30_000] as const;

const NONE: PhotoTurns = { turns: [], version: 0, outdated: false, changedAt: 0, snapping: false };

const photos = new Map<string, PhotoTurns>();
const listeners = new Set<() => void>();
let lastId = 0;

function change(imageHash: string, next: (photo: PhotoTurns) => PhotoTurns): void {
  photos.set(imageHash, next(photoTurns.get(imageHash)));
  listeners.forEach(listener => listener());
}

function loadIfSettled(photo: PhotoTurns): PhotoTurns {
  if (!photo.outdated || photo.turns.some(turn => turn.step === "sent")) return photo;
  return {
    ...photo,
    turns: photo.turns.map(turn => ({ ...turn, step: "loading" })),
    version: Math.max(Date.now(), photo.version + 1),
    outdated: false,
  };
}

const withNewPicture = (photo: PhotoTurns): PhotoTurns =>
  loadIfSettled({ ...photo, outdated: true, changedAt: Date.now() });

const without = (photo: PhotoTurns, id: number): PhotoTurns => ({
  ...photo,
  turns: photo.turns.filter(turn => turn.id !== id),
});

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

async function watchForTurn(imageHash: string, id: number, server: TurnServer): Promise<void> {
  let seen = server.shownRevision;
  for (const ms of ASK_AGAIN_AFTER_MS) {
    await pause(ms);
    const revision = await server.askRevision().catch(() => undefined);
    if (revision === undefined || revision === seen) continue;
    seen = revision;
    change(imageHash, photo => withNewPicture(without(photo, id)));
    server.onNewPicture();
  }
  change(imageHash, photo => loadIfSettled(without(photo, id)));
}

export const photoTurns = {
  get(imageHash: string | undefined): PhotoTurns {
    return (imageHash !== undefined && photos.get(imageHash)) || NONE;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  async turn(imageHash: string, degrees: number, server: TurnServer): Promise<void> {
    lastId += 1;
    const id = lastId;
    change(imageHash, photo => ({ ...photo, turns: [...photo.turns, { id, degrees, step: "sent" }] }));
    let answer: { picturePending: boolean };
    try {
      answer = await server.send();
    } catch (error) {
      const failure = server.failureOf(error);
      if (failure !== "lost") change(imageHash, photo => loadIfSettled(without(photo, id)));
      if (failure !== "refused") await watchForTurn(imageHash, id, server);
      return;
    }
    if (answer.picturePending) {
      await watchForTurn(imageHash, id, server);
      return;
    }
    change(imageHash, photo =>
      withNewPicture({ ...photo, turns: photo.turns.map(turn => (turn.id === id ? { ...turn, step: "taken" } : turn)) })
    );
  },
  imageLoaded(imageHash: string): void {
    if (!photoTurns.get(imageHash).turns.some(turn => turn.step === "loading")) return;
    change(imageHash, photo => ({
      ...photo,
      turns: photo.turns.filter(turn => turn.step !== "loading"),
      snapping: true,
    }));
  },
  snapped(imageHash: string): void {
    change(imageHash, photo => ({ ...photo, snapping: false }));
  },
};
