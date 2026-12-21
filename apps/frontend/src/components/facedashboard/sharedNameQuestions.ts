import type { NamedPerson } from "@librephotos/api-client";
import type { SharedNameGroup } from "./sharedNameGroups";

export type SharedNameQuestion = Readonly<{
  group: SharedNameGroup;
  faceIds: readonly number[];
  existing: NamedPerson | null;
}>;

export type SharedNameQuestions = Readonly<{ queue: readonly SharedNameQuestion[]; opened: boolean }>;

export const NO_QUESTIONS: SharedNameQuestions = { queue: [], opened: false };

export function asking(state: SharedNameQuestions, question: SharedNameQuestion): SharedNameQuestions {
  if (!state.opened) return { queue: [question], opened: true };
  const waiting = state.queue.findIndex(({ group }) => group.id === question.group.id);
  if (waiting === -1) return { ...state, queue: [...state.queue, question] };
  return {
    ...state,
    queue: state.queue.map((entry, index) =>
      index === waiting ? { ...entry, faceIds: [...new Set([...entry.faceIds, ...question.faceIds])] } : entry
    ),
  };
}

export function withExisting(state: SharedNameQuestions, existing: NamedPerson | null): SharedNameQuestions {
  return { ...state, queue: state.queue.map((entry, index) => (index === 0 ? { ...entry, existing } : entry)) };
}

export function afterFirst(state: SharedNameQuestions): SharedNameQuestions {
  return state.queue.length > 1 ? { ...state, queue: state.queue.slice(1) } : { ...state, opened: false };
}
