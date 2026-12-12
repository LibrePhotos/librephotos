export const DEFAULT_BURST_INTERVAL_MS = 2000;

const SINGLE_FRAME_DRIVE_CODES = new Set([0, 2, 6, 9]);
const NO_SEQUENCE_POSITION = new Set([0, 255, 65535]);
const OFF_WORDS = new Set(["", "0", "off", "no", "false", "n/a"]);

export type TagValue = number | string | boolean | null | undefined;

export function tagCode(value: TagValue): number | null {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function burstModeIsOn(value: TagValue): boolean {
  if (value === null || value === undefined) return false;
  const code = tagCode(value);
  if (code !== null) return code !== 0;
  return !OFF_WORDS.has(String(value).trim().toLowerCase());
}

export function continuousDriveIsOn(value: TagValue): boolean {
  if (value === null || value === undefined) return false;
  const code = tagCode(value);
  if (code !== null) return !SINGLE_FRAME_DRIVE_CODES.has(code);
  const text = String(value).trim().toLowerCase();
  return text.startsWith("continuous") || text === "on";
}

export function sequencePosition(value: TagValue): number | null {
  if (value === null || value === undefined) return null;
  const code = tagCode(value);
  if (code === null || code < 0 || NO_SEQUENCE_POSITION.has(code)) return null;
  return code;
}

export type Frame = {
  id: string;
  path: string;
  takenAt: string | null;
  subsec: string | null;
  addedMs: number;
  camera: string | null;
  serial: string | null;
  imageNumber: number | null;
  burstMode: TagValue;
  continuousDrive: TagValue;
  sequenceNumber: TagValue;
};

const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/;

function wallClockMs(iso: string): { ms: number; fraction: boolean } | null {
  const m = WALL_CLOCK.exec(iso);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, frac] = m;
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (!Number.isFinite(ms)) return null;
  const extra = frac ? Math.round(Number(`0.${frac}`) * 1000) : 0;
  return { ms: ms + extra, fraction: frac !== undefined && Number(frac) !== 0 };
}

export function captureMs(frame: Pick<Frame, "takenAt" | "subsec">): number | null {
  if (frame.takenAt === null) return null;
  const base = wallClockMs(frame.takenAt);
  if (base === null) return null;
  if (base.fraction) return base.ms;
  const digits = /^\d+/.exec((frame.subsec ?? "").trim());
  if (!digits) return base.ms;
  return base.ms + Math.round(Number(`0.${digits[0]}`) * 1_000_000) / 1000;
}

const dirname = (path: string) => path.replace(/[\\/][^\\/]*$/, "");
const basename = (path: string) => path.split(/[\\/]/).pop() ?? path;
const stemOf = (path: string) => basename(path).replace(/\.[^.]*$/, "");

type FrameKey = [number, number, string];

export function frameOrder(frame: Frame): FrameKey {
  return [captureMs(frame) ?? frame.addedMs, frame.imageNumber ?? -1, frame.path];
}

export function compareFrames(a: Frame, b: Frame): number {
  const ka = frameOrder(a);
  const kb = frameOrder(b);
  if (ka[0] !== kb[0]) return ka[0] - kb[0];
  if (ka[1] !== kb[1]) return ka[1] - kb[1];
  return ka[2] < kb[2] ? -1 : ka[2] > kb[2] ? 1 : 0;
}

export function splitByBody(frames: readonly Frame[]): Frame[][] {
  const bodies = new Map<string, Frame[]>();
  const unknown: Frame[] = [];
  for (const f of frames) {
    if (f.serial === null) {
      unknown.push(f);
      continue;
    }
    const list = bodies.get(f.serial) ?? [];
    list.push(f);
    bodies.set(f.serial, list);
  }
  const known = [...bodies.values()];
  const [only] = known;
  if (known.length === 1 && only) return [[...only, ...unknown]];
  return unknown.length > 0 ? [...known, unknown] : known;
}

type Position = (frame: Frame) => number | null;

function startsNewBurst(previous: Frame, frame: Frame, intervalMs: number | null, position: Position | null, consecutive: boolean): boolean {
  if (intervalMs !== null) {
    const before = captureMs(previous);
    const after = captureMs(frame);
    if (before === null || after === null || after - before > intervalMs) return true;
  }
  if (position !== null) {
    const b = position(previous);
    const a = position(frame);
    if (b !== null && a !== null) return consecutive ? a !== b + 1 : a <= b;
  }
  return false;
}

export function splitIntoBursts(frames: readonly Frame[], intervalMs: number | null, position: Position | null = null, consecutive = false): Frame[][] {
  const bursts: Frame[][] = [];
  let previous: Frame | null = null;
  for (const frame of [...frames].sort(compareFrames)) {
    const last = bursts[bursts.length - 1];
    if (previous === null || last === undefined || startsNewBurst(previous, frame, intervalMs, position, consecutive)) bursts.push([frame]);
    else last.push(frame);
    previous = frame;
  }
  return bursts;
}

type Pattern = { regexes: RegExp[] };

const NAME_PATTERNS: Pattern[] = [
  { regexes: [/^(?<frame>\d+)IMG_\d+_BURST(?<burst>\d+)(?:_COVER)?$/i, /^(?<burst>.+)_BURST(?<frame>\d+)(?:_COVER)?$/i] },
  { regexes: [/^(?<burst>\d{8}_\d{6})_(?<frame>\d{3})(?:_COVER)?$/i] },
];

export function burstNameOf(path: string): string | null {
  const stem = stemOf(path);
  for (const pattern of NAME_PATTERNS) {
    for (const regex of pattern.regexes) {
      const burst = regex.exec(stem)?.groups?.burst;
      if (burst !== undefined) return burst;
    }
  }
  return null;
}

type Rule = {
  key(frame: Frame): string | null;
  intervalMs: number | null;
  position: Position | null;
};

const RULES: Rule[] = [
  {
    key: f =>
      (burstModeIsOn(f.burstMode) || continuousDriveIsOn(f.continuousDrive)) && f.takenAt !== null ? `burst_${dirname(f.path)}_${f.camera ?? "unknown"}` : null,
    intervalMs: DEFAULT_BURST_INTERVAL_MS,
    position: null,
  },
  {
    key: f => (sequencePosition(f.sequenceNumber) !== null && f.takenAt !== null ? `seq_${dirname(f.path)}_${f.camera ?? "unknown"}` : null),
    intervalMs: DEFAULT_BURST_INTERVAL_MS,
    position: f => sequencePosition(f.sequenceNumber),
  },
  {
    key: f => {
      const burst = burstNameOf(f.path);
      return burst === null ? null : `filename_${dirname(f.path)}_${burst}`;
    },
    intervalMs: null,
    position: null,
  },
];

export function detectBursts(frames: readonly Frame[]): Frame[][] {
  const groups = new Map<string, { rule: Rule; frames: Frame[] }>();
  for (const frame of frames) {
    for (const rule of RULES) {
      const key = rule.key(frame);
      if (key === null) continue;
      const group = groups.get(key) ?? { rule, frames: [] };
      group.frames.push(frame);
      groups.set(key, group);
      break;
    }
  }
  const stacked = new Set<string>();
  const out: Frame[][] = [];
  for (const { rule, frames: members } of groups.values()) {
    for (const body of splitByBody(members)) {
      for (const burst of splitIntoBursts(body, rule.intervalMs, rule.position)) {
        const fresh = burst.filter(f => !stacked.has(f.id));
        if (fresh.length < 2) continue;
        for (const f of fresh) stacked.add(f.id);
        out.push(fresh);
      }
    }
  }
  return out;
}

export function burstCover(burst: readonly Frame[]): Frame | undefined {
  const ordered = [...burst].sort(compareFrames);
  return ordered[Math.floor(ordered.length / 2)];
}
