import React, { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useHistory, useLocation } from "@docusaurus/router";
import Link from "@docusaurus/Link";
import Translate, { translate } from "@docusaurus/Translate";
import useIsBrowser from "@docusaurus/useIsBrowser";
import releases from "@site/src/data/releases.json";
import { sinceState } from "@site/src/data/releases";
import {
  answersToSearch,
  CHIPS,
  COMPUTERS,
  GOALS,
  needsChip,
  nextQuestion,
  parseAnswers,
  recogniseVisitor,
  recommend,
  type Answers,
  type Chip,
  type Computer,
  type Goal,
  type Visitor,
} from "@site/src/data/whichProgram";
import { GOAL_ART } from "./art";
import { AppleIcon, CheckIcon, LinuxIcon, ServerIcon, WindowsIcon } from "./icons";
import { goalText } from "./goals";
import { resultFor, type Result } from "./results";
import styles from "./styles.module.css";

const UNKNOWN_VISITOR: Visitor = { computer: null, onPhone: false };
const RESULT_ID = "result";
const OFFERED = COMPUTERS.filter((computer) => computer !== "linux" || sinceState("1.9.0", releases).released);

function offered(computer: Computer | null): Computer | null {
  return computer && OFFERED.includes(computer) ? computer : null;
}

type UserAgentData = { getHighEntropyValues(hints: string[]): Promise<{ architecture?: string }> };

function hasUserAgentData(candidate: Navigator): candidate is Navigator & { userAgentData: UserAgentData } {
  return "userAgentData" in candidate;
}

function useHasAppleChip(computer: Computer | null): boolean {
  const [hasAppleChip, setHasAppleChip] = useState(false);
  useEffect(() => {
    if (computer !== "mac" || !hasUserAgentData(navigator)) {
      return undefined;
    }
    let active = true;
    navigator.userAgentData.getHighEntropyValues(["architecture"]).then(
      ({ architecture }) => {
        if (active) {
          setHasAppleChip(architecture === "arm");
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [computer]);
  return hasAppleChip;
}

type Option<T extends string> = { value: T; title: string; sub?: string; picture: ReactNode };

type QuestionProps<T extends string> = {
  id: string;
  legend: string;
  hint?: ReactNode;
  options: Option<T>[];
  value: T | null;
  large?: boolean;
  onChoose: (value: T) => void;
};

function Question<T extends string>({ id, legend, hint, options, value, large = false, onChoose }: QuestionProps<T>) {
  const hintId = useId();
  return (
    <fieldset id={id} className={styles.question} aria-describedby={hint ? hintId : undefined}>
      <legend className={styles.legend}>{legend}</legend>
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      <div className={styles.answers} data-large={large || undefined} data-count={options.length}>
        {options.map((option) => (
          <label key={option.value} className={styles.answer} data-checked={option.value === value || undefined}>
            <input
              type="radio"
              className={styles.radio}
              name={id}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChoose(option.value)}
            />
            <span className={styles.picture}>{option.picture}</span>
            <span className={styles.answerText}>
              <strong>{option.title}</strong>
              {option.sub ? <span>{option.sub}</span> : null}
            </span>
            <span className={styles.check}>
              <CheckIcon />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function goalOptions(): Option<Goal>[] {
  return GOALS.map((goal) => {
    const Art = GOAL_ART[goal];
    return { value: goal, ...goalText(goal), picture: <Art /> };
  });
}

function computerOptions(): Option<Computer>[] {
  const options: Record<Computer, Omit<Option<Computer>, "value">> = {
    windows: {
      title: translate({ id: "download.computer.windows", message: "Windows PC" }),
      picture: <WindowsIcon />,
    },
    mac: { title: translate({ id: "download.computer.mac", message: "Mac" }), picture: <AppleIcon /> },
    linux: { title: translate({ id: "download.computer.linux", message: "Linux" }), picture: <LinuxIcon /> },
    docker: {
      title: translate({ id: "download.computer.docker", message: "A NAS or a server" }),
      sub: translate({ id: "download.computer.docker.sub", message: "I know Docker." }),
      picture: <ServerIcon />,
    },
  };
  return OFFERED.map((computer) => ({ value: computer, ...options[computer] }));
}

function chipOptions(): Option<Chip>[] {
  const options: Record<Chip, Omit<Option<Chip>, "value" | "picture">> = {
    apple: {
      title: translate({ id: "download.chip.apple", message: "Apple" }),
      sub: translate({ id: "download.chip.apple.sub", message: "It says Apple M1, M2 or a higher number." }),
    },
    intel: {
      title: translate({ id: "download.chip.intel", message: "Intel" }),
      sub: translate({ id: "download.chip.intel.sub", message: "It says Intel." }),
    },
  };
  return CHIPS.map((chip) => ({ value: chip, ...options[chip], picture: <ChipIcon chip={chip} /> }));
}

function ChipIcon({ chip }: { chip: Chip }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="5" y="5" width="14" height="14" rx="2" />
      <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
      <text x="12" y="15.2" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor" stroke="none">
        {chip === "apple" ? "M" : "i"}
      </text>
    </svg>
  );
}

function computerHint(visitor: Visitor, answered: Computer | null): string | undefined {
  if (visitor.onPhone) {
    return translate({
      id: "download.computer.onPhone",
      message: "LibrePhotos runs on a computer, not on a phone or tablet. Choose the one you have at home.",
    });
  }
  if (answered || !visitor.computer) {
    return undefined;
  }
  if (visitor.computer === "windows") {
    return translate({
      id: "download.computer.recognised.windows",
      message: "You are on a Windows PC right now, so it is already chosen.",
    });
  }
  return visitor.computer === "mac"
    ? translate({
        id: "download.computer.recognised.mac",
        message: "You are on a Mac right now, so it is already chosen.",
      })
    : translate({
        id: "download.computer.recognised.linux",
        message: "You are on Linux right now, so it is already chosen.",
      });
}

function ResultCard({ result, onPhone }: { result: Result; onPhone: boolean }) {
  return (
    <>
      <div className={styles.resultAction}>
        {result.action.to.startsWith("#") ? (
          <a className={styles.download} href={result.action.to}>
            {result.action.label}
          </a>
        ) : (
          <Link className={styles.download} to={result.action.to}>
            {result.action.label}
          </Link>
        )}
        {result.requirement ? <span className={styles.requirement}>{result.requirement}</span> : null}
      </div>
      <div className={styles.resultDetails}>
        <p className={styles.next}>
          <strong>
            <Translate id="download.result.next">What happens next:</Translate>
          </strong>{" "}
          {result.next}
        </p>
        {onPhone && result.isDownload ? (
          <p className={styles.note}>
            <Translate id="download.result.onPhone">
              You are on a phone or tablet. Open this page on your computer to download it there.
            </Translate>
          </p>
        ) : null}
        {result.notes.map((note) => (
          <p key={note} className={styles.note}>
            {note}
          </p>
        ))}
        {result.links.length > 0 ? (
          <ul className={styles.resultLinks}>
            {result.links.map((link) => (
              <li key={link.to}>
                <Link to={link.to}>{link.label}</Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </>
  );
}

function showNext(answers: Answers) {
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .getElementById(nextQuestion(answers) ?? RESULT_ID)
    ?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
}

export default function Chooser(): ReactNode {
  const isBrowser = useIsBrowser();
  const history = useHistory();
  const { pathname, search, hash } = useLocation();
  const visitor = useMemo(() => {
    if (!isBrowser) {
      return UNKNOWN_VISITOR;
    }
    const { computer, onPhone } = recogniseVisitor(navigator.userAgent, navigator.maxTouchPoints);
    return { computer: offered(computer), onPhone };
  }, [isBrowser]);
  const hasAppleChip = useHasAppleChip(visitor.computer);
  const given = parseAnswers(isBrowser ? search : "");
  const answers: Answers = {
    goal: given.goal,
    computer: offered(given.computer) ?? visitor.computer,
    chip: given.chip ?? (hasAppleChip ? "apple" : null),
  };
  const recommendation = recommend(answers);
  const result = recommendation ? resultFor(recommendation) : null;

  const usesPointer = useRef(false);
  const pendingScroll = useRef(true);
  const answersKey = answersToSearch(answers);
  useEffect(() => {
    const shown = parseAnswers(answersKey);
    if (pendingScroll.current && shown.goal) {
      pendingScroll.current = false;
      showNext(shown);
    }
  }, [answersKey]);

  const choose = (change: Partial<Answers>) => {
    pendingScroll.current = usesPointer.current;
    history.replace({ pathname, search: answersToSearch({ ...given, ...change }), hash });
  };

  return (
    <div
      className={styles.chooser}
      onPointerDownCapture={() => {
        usesPointer.current = true;
      }}
      onKeyDownCapture={() => {
        usesPointer.current = false;
      }}
    >
      <noscript>
        <p className={styles.note}>
          <Translate id="download.noScript">
            These questions need JavaScript. The overview further down says the same without it.
          </Translate>
        </p>
      </noscript>
      <Question
        id="goal"
        legend={translate({ id: "download.goal", message: "What do you want to do?" })}
        options={goalOptions()}
        value={answers.goal}
        large
        onChoose={(goal) => choose({ goal })}
      />
      <Question
        id="computer"
        legend={translate({ id: "download.computer", message: "Which computer do you want to use?" })}
        hint={computerHint(visitor, given.computer)}
        options={computerOptions()}
        value={answers.computer}
        onChoose={(computer) => choose({ computer })}
      />
      {needsChip(answers) ? (
        <Question
          id="chip"
          legend={translate({ id: "download.chip", message: "Which chip does your Mac have?" })}
          hint={translate({
            id: "download.chip.hint",
            message: "Click the apple at the top left of your screen, then About This Mac.",
          })}
          options={chipOptions()}
          value={answers.chip}
          onChoose={(chip) => choose({ chip })}
        />
      ) : null}
      <section id={RESULT_ID} className={styles.result} data-empty={result ? undefined : true}>
        <div role="status" className={styles.resultHead}>
          {result ? (
            <>
              <p className={styles.eyebrow}>{result.eyebrow}</p>
              <h2 className={styles.resultTitle}>{result.title}</h2>
              <p className={styles.resultBody}>{result.body}</p>
            </>
          ) : null}
        </div>
        {result ? <ResultCard result={result} onPhone={visitor.onPhone} /> : null}
      </section>
    </div>
  );
}
