import type { JobFailure } from "@/sync/jobs/status";
import type { JobKind } from "@/sync/jobs/types";

export type ProblemKind = "photoAccess" | "network" | "signIn" | "storage" | "unknown";

export type ProblemGroup = {
  key: string;
  jobKind: JobKind;
  problem: ProblemKind;
  count: number;
  terminal: boolean;
  detail: string;
};

const PATTERNS: readonly [ProblemKind, RegExp][] = [
  ["photoAccess", /permission|AndroidManifest|PHPhotoLibrary|photo access|media library denied|not authori[sz]ed to access/i],
  ["signIn", /\b401\b|unauthori[sz]ed|token (is )?(invalid|expired)|not signed in/i],
  ["network", /network|timed? ?out|ECONN|ENOTFOUND|EHOSTUNREACH|failed to fetch|offline|socket|\b50[234]\b/i],
  ["storage", /ENOSPC|no space|disk full|storage (is )?full/i],
];

export function problemOf(message: string | null | undefined): ProblemKind {
  if (!message) return "unknown";
  return PATTERNS.find(([, pattern]) => pattern.test(message))?.[0] ?? "unknown";
}

export function problemFixesInSettings(problem: ProblemKind): boolean {
  return problem === "photoAccess";
}

export function groupFailures(failures: readonly JobFailure[]): ProblemGroup[] {
  const groups = new Map<string, ProblemGroup>();
  for (const failure of failures) {
    const detail = failure.lastError ?? "";
    const problem = problemOf(detail);
    const key = `${failure.kind}|${problem}|${problem === "unknown" ? detail : ""}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
      group.terminal = group.terminal || failure.terminal;
    } else {
      groups.set(key, { key, jobKind: failure.kind, problem, count: 1, terminal: failure.terminal, detail });
    }
  }
  return [...groups.values()];
}
