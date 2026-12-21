import { useRef, useState } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type AcceptedNameSuggestion, type NamedPerson } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { SUGGESTION_VIEW } from "./faceTabs";
import {
  acceptTarget,
  askAbout,
  forgotten,
  isGone,
  isRefused,
  makesPerson,
  nameTakenBy,
  remembered,
  undoneIn,
  type Choice,
  type NamedMemory,
  type SharedCard,
} from "./sharedNames";

export type SharedOutcome =
  | Readonly<{ kind: "yes"; card: SharedCard; key: number; answer: AcceptedNameSuggestion }>
  | Readonly<{ kind: "no"; card: SharedCard; faceIds: readonly number[] }>;

export type SharedNaming = Readonly<{ card: SharedCard; faceIds: readonly number[] }>;

export type SharedNameAnswers = Readonly<{
  memory: NamedMemory;
  outcome: SharedOutcome | null;
  naming: SharedNaming | null;
  busy: boolean;
  accept: (card: SharedCard, faceIds: readonly number[]) => void;
  reject: (card: SharedCard, faceIds: readonly number[]) => void;
  rename: (card: SharedCard, faceIds: readonly number[]) => void;
  named: (name: string, person?: NamedPerson) => void;
  cancelNaming: () => void;
  undo: () => void;
}>;

export function useSharedNameAnswers(refresh: () => void): SharedNameAnswers {
  const { t } = useTranslation();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const [memory, setMemory] = useState<NamedMemory>([]);
  const memoryNow = useRef<NamedMemory>([]);
  const [outcome, setOutcome] = useState<SharedOutcome | null>(null);
  const [naming, setNaming] = useState<SharedNaming | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const nextKey = useRef(0);

  const remember = (next: NamedMemory) => {
    memoryNow.current = next;
    setMemory(next);
  };

  const run = async (work: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      inFlight.current = false;
      setBusy(false);
      refresh();
    }
  };

  const failed = (card: SharedCard, error: unknown) => {
    if (isGone(error)) pushToast({ level: "info", message: t("faces.shared.gone", { name: card.name }) });
    else pushToast({ level: "error", message: t("faces.labelFailed") });
    if (isRefused(error)) remember(forgotten(memoryNow.current, card.id));
  };

  const askWho = (card: SharedCard, faceIds: readonly number[], existing: NamedPerson) =>
    Alert.alert(t("faces.shared.alreadyHave", { name: existing.name }), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("faces.shared.someoneElse"), onPress: () => setNaming({ card, faceIds }) },
      { text: t("faces.shared.samePerson"), onPress: () => send(card, faceIds, { personId: existing.id }) },
    ]);

  function send(card: SharedCard, faceIds: readonly number[], choice: Choice) {
    void run(async () => {
      const before = memoryNow.current;
      try {
        const answer = await endpoints.acceptNameSuggestion(client, card.id, {
          faceIds,
          ...acceptTarget(card, before, choice),
          ...SUGGESTION_VIEW,
        });
        nextKey.current += 1;
        const key = nextKey.current;
        const made = makesPerson(card, before, choice);
        remember(remembered(memoryNow.current, { key, suggestionId: card.id, person: answer.person, made, undone: false }));
        setOutcome({ kind: "yes", card, key, answer });
      } catch (error) {
        const existing = nameTakenBy(error);
        if (existing) askWho(card, faceIds, existing);
        else failed(card, error);
      }
    });
  }

  const accept = (card: SharedCard, faceIds: readonly number[]) => {
    if (faceIds.length === 0 || inFlight.current) return;
    const existing = askAbout(card, memoryNow.current);
    if (existing) askWho(card, faceIds, existing);
    else send(card, faceIds, {});
  };

  const reject = (card: SharedCard, faceIds: readonly number[]) => {
    if (faceIds.length === 0) return;
    void run(async () => {
      try {
        const answer = await endpoints.rejectNameSuggestion(client, card.id, { faceIds, ...SUGGESTION_VIEW });
        setOutcome({ kind: "no", card, faceIds: answer.face_ids });
      } catch (error) {
        failed(card, error);
      }
    });
  };

  const rename = (card: SharedCard, faceIds: readonly number[]) => {
    if (faceIds.length > 0 && !inFlight.current) setNaming({ card, faceIds });
  };

  const named = (name: string, person?: NamedPerson) => {
    const pending = naming;
    setNaming(null);
    if (pending) send(pending.card, pending.faceIds, person ? { personId: person.id } : { newName: name });
  };

  const undo = () => {
    const target = outcome;
    if (!target) return;
    void run(async () => {
      try {
        if (target.kind === "yes") {
          await endpoints.restoreFaceLabels(client, target.answer.previous, target.answer.person.id);
          remember(undoneIn(memoryNow.current, target.key));
        } else {
          await endpoints.restoreNameSuggestion(client, target.card.id, target.faceIds);
        }
        setOutcome(null);
        pushToast({ level: "info", message: t("faces.undone") });
      } catch {
        pushToast({ level: "error", message: t("faces.undoFailed") });
      }
    });
  };

  return {
    memory,
    outcome,
    naming,
    busy,
    accept,
    reject,
    rename,
    named,
    cancelNaming: () => setNaming(null),
    undo,
  };
}
