import type { NamedPerson, NameSuggestionListRequest } from "@librephotos/api-client";
import { useCallbackRef } from "@mantine/hooks";
import { useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api_client/apiError";
import { nameTakenBy, useAcceptSharedNameMutation, useRejectSharedNameMutation } from "../../../api_client/faces/hooks";
import { inTurn } from "../../../api_client/inTurn";
import { useSettleEach } from "../../../api_client/useSettleEach";
import type { FacesTabLists } from "../facesCounters";
import { withChosenNames } from "../sharedNameGroups";
import type { SharedNameGroup } from "../sharedNameGroups";
import { afterFirst, asking, NO_QUESTIONS, withExisting } from "../sharedNameQuestions";
import type { FaceActionsState } from "./useFaceActions";

type Choice = Readonly<{ newName?: string; personId?: number }>;
type Answer = Choice & Readonly<{ group: SharedNameGroup; faceIds: readonly number[] }>;

export type SharedNameAnswers = Readonly<{
  accept: (group: SharedNameGroup, faceIds: readonly number[]) => void;
  reject: (group: SharedNameGroup, faceIds: readonly number[]) => void;
  rename: (group: SharedNameGroup, faceIds: readonly number[]) => void;
}>;

export const useListsWithChosenNames = (
  lists: FacesTabLists,
  chosen: ReadonlyMap<number, NamedPerson>
): FacesTabLists => useMemo(() => ({ ...lists, inferred: withChosenNames(lists.inferred, chosen) }), [lists, chosen]);

const refused = (error: unknown) => error instanceof ApiError && error.status < 500;

export function useSharedNames(
  track: FaceActionsState["track"],
  dropFaces: (faceIds: readonly number[]) => void,
  view: NameSuggestionListRequest
) {
  const settleEach = useSettleEach();
  const { mutateAsync: acceptName } = useAcceptSharedNameMutation();
  const { mutateAsync: rejectName } = useRejectSharedNameMutation();
  const [questions, setQuestions] = useState(NO_QUESTIONS);
  const [chosen, setChosen] = useState<ReadonlyMap<number, NamedPerson>>(() => new Map());
  const chosenNow = useRef(chosen);
  const naming = useRef(new Set<Answer>());

  const choose = (suggestionId: number, person: NamedPerson | null) => {
    const next = new Map(chosenNow.current);
    if (person) next.set(suggestionId, person);
    else next.delete(suggestionId);
    chosenNow.current = next;
    setChosen(next);
  };

  const ask = (group: SharedNameGroup, faceIds: readonly number[], existing: NamedPerson | null) => {
    if (faceIds.length > 0) setQuestions(state => asking(state, { group, faceIds, existing }));
  };

  const sendAccept = async ({ group, faceIds, newName, personId }: Answer) => {
    const known = newName === undefined ? chosenNow.current.get(group.id)?.id : undefined;
    const answer = await acceptName({
      suggestionId: group.id,
      name: group.name,
      faceIds,
      view,
      newName,
      personId: personId ?? known,
    });
    choose(group.id, answer.person);
    return answer;
  };

  const lineOf = (group: SharedNameGroup) => `shared-name-${group.id}`;

  const send = (answer: Answer) => {
    const { group, faceIds } = answer;
    if (faceIds.length === 0) return;
    const { onSuccess, onError } = track(faceIds, () => dropFaces(faceIds));
    naming.current.add(answer);
    settleEach((variables: Answer) => inTurn(lineOf(group), () => sendAccept(variables)), answer, {
      onSuccess: () => {
        naming.current.delete(answer);
        onSuccess();
      },
      onError: error => {
        naming.current.delete(answer);
        onError();
        const existing = nameTakenBy(error);
        if (existing) ask(group, faceIds, existing);
        else if (refused(error)) choose(group.id, null);
      },
    });
  };

  const isNaming = (group: SharedNameGroup) => [...naming.current].some(answer => answer.group.id === group.id);

  const accept = useCallbackRef((group: SharedNameGroup, faceIds: readonly number[]) => {
    const { existing } = group.sharedName;
    if (existing && !isNaming(group)) ask(group, faceIds, existing);
    else send({ group, faceIds });
  });

  const reject = useCallbackRef((group: SharedNameGroup, faceIds: readonly number[]) => {
    if (faceIds.length === 0) return;
    settleEach(
      (ids: readonly number[]) =>
        inTurn(lineOf(group), () => rejectName({ suggestionId: group.id, name: group.name, faceIds: ids, view })),
      faceIds,
      track(faceIds, () => dropFaces(faceIds))
    );
  });

  const rename = useCallbackRef((group: SharedNameGroup, faceIds: readonly number[]) => ask(group, faceIds, null));

  const question = questions.queue[0];
  const answerQuestion = (choice: Choice) => {
    if (!question || !questions.opened) return;
    setQuestions(afterFirst);
    send({ group: question.group, faceIds: question.faceIds, ...choice });
  };

  return {
    answers: useMemo<SharedNameAnswers>(() => ({ accept, reject, rename }), [accept, reject, rename]),
    chosen,
    dialog: {
      question,
      opened: questions.opened,
      samePerson: (person: NamedPerson) => answerQuestion({ personId: person.id }),
      nameAs: (newName: string) => answerQuestion({ newName }),
      setExisting: (person: NamedPerson | null) => setQuestions(state => withExisting(state, person)),
      cancel: () => setQuestions(afterFirst),
    },
  };
}

export type SharedNameDialog = ReturnType<typeof useSharedNames>["dialog"];
