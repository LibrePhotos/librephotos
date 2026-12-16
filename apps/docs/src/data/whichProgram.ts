export const GOALS = ["find", "look", "share"] as const;
export const COMPUTERS = ["windows", "mac", "linux", "docker"] as const;
export const CHIPS = ["apple", "intel"] as const;

export type Goal = (typeof GOALS)[number];
export type Computer = (typeof COMPUTERS)[number];
export type Chip = (typeof CHIPS)[number];

export type Answers = { goal: Goal | null; computer: Computer | null; chip: Chip | null };
export type Question = "goal" | "computer" | "chip";

export type Recommendation =
  | "serverWindows"
  | "serverWindowsShared"
  | "serverMac"
  | "serverMacShared"
  | "serverLinux"
  | "serverLinuxShared"
  | "viewerWindows"
  | "viewerMac"
  | "viewerMacInsteadOfServer"
  | "viewerLinux"
  | "otherComputer"
  | "docker"
  | "dockerShared"
  | "dockerInsteadOfViewer";

export const CHOOSER_PATH = "/download";

function oneOf<T extends string>(options: readonly T[], value: string | null): T | null {
  return options.find((option) => option === value) ?? null;
}

export function parseAnswers(search: string): Answers {
  const params = new URLSearchParams(search);
  return {
    goal: oneOf(GOALS, params.get("goal")),
    computer: oneOf(COMPUTERS, params.get("computer")),
    chip: oneOf(CHIPS, params.get("chip")),
  };
}

export function answersToSearch(answers: Answers): string {
  const params = new URLSearchParams();
  for (const question of ["goal", "computer", "chip"] as const) {
    const answer = answers[question];
    if (answer) {
      params.set(question, answer);
    }
  }
  const search = params.toString();
  return search ? `?${search}` : "";
}

export function chooserFor(goal: Goal): string {
  return `${CHOOSER_PATH}${answersToSearch({ goal, computer: null, chip: null })}`;
}

export function needsChip({ goal, computer }: Pick<Answers, "goal" | "computer">): boolean {
  return computer === "mac" && (goal === "find" || goal === "share");
}

export function nextQuestion(answers: Answers): Question | null {
  if (!answers.goal) {
    return "goal";
  }
  if (!answers.computer) {
    return "computer";
  }
  return needsChip(answers) && !answers.chip ? "chip" : null;
}

const FOR_WINDOWS: Record<Goal, Recommendation> = {
  find: "serverWindows",
  look: "viewerWindows",
  share: "serverWindowsShared",
};

const FOR_LINUX: Record<Goal, Recommendation> = {
  find: "serverLinux",
  look: "viewerLinux",
  share: "serverLinuxShared",
};

const FOR_DOCKER: Record<Goal, Recommendation> = {
  find: "docker",
  look: "dockerInsteadOfViewer",
  share: "dockerShared",
};

const FOR_MAC: Record<Chip, Record<Goal, Recommendation>> = {
  apple: { find: "serverMac", look: "viewerMac", share: "serverMacShared" },
  intel: { find: "viewerMacInsteadOfServer", look: "viewerMac", share: "otherComputer" },
};

export function recommend(answers: Answers): Recommendation | null {
  const { goal, computer, chip } = answers;
  if (!goal || !computer || nextQuestion(answers)) {
    return null;
  }
  if (computer === "windows") {
    return FOR_WINDOWS[goal];
  }
  if (computer === "linux") {
    return FOR_LINUX[goal];
  }
  if (computer === "docker") {
    return FOR_DOCKER[goal];
  }
  return FOR_MAC[chip ?? "apple"][goal];
}

export type Visitor = { computer: Computer | null; onPhone: boolean };

export function recogniseVisitor(userAgent: string, maxTouchPoints: number): Visitor {
  if (/android|iphone|ipad|ipod|mobile/i.test(userAgent)) {
    return { computer: null, onPhone: true };
  }
  if (/windows nt/i.test(userAgent)) {
    return { computer: "windows", onPhone: false };
  }
  if (/macintosh/i.test(userAgent)) {
    return maxTouchPoints > 1 ? { computer: null, onPhone: true } : { computer: "mac", onPhone: false };
  }
  if (/linux/i.test(userAgent) && !/cros/i.test(userAgent)) {
    return { computer: "linux", onPhone: false };
  }
  return { computer: null, onPhone: false };
}
