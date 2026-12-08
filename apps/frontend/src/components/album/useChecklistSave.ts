import { useRef, useState } from "react";
import { notification } from "../../service/notifications";
import { SAVE_TIMEOUT_MS, settleWithin } from "../../util/settleWithin";

function toggled(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id];
}

function sameIds(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every(id => b.includes(id));
}

export function useChecklistSave(
  initial: readonly number[],
  put: (ids: number[]) => Promise<unknown>,
  refresh: () => Promise<readonly number[] | undefined>
) {
  const [checked, setChecked] = useState<number[]>(() => [...initial]);
  const stored = useRef<number[]>([...initial]);
  const wanted = useRef<number[]>([...initial]);
  const busy = useRef(false);
  const readDue = useRef(false);
  const changes = useRef(0);

  const show = (ids: number[]) => {
    wanted.current = ids;
    setChecked(ids);
  };

  const read = () => {
    readDue.current = false;
    busy.current = true;
    const unsent = !sameIds(wanted.current, stored.current);
    const before = changes.current;
    void settleWithin(refresh(), SAVE_TIMEOUT_MS, undefined).then(fresh => {
      busy.current = false;
      if (fresh) {
        stored.current = [...fresh];
        if (!unsent && changes.current === before) show(stored.current);
      }
      next();
    });
  };

  const send = () => {
    const sent = wanted.current;
    busy.current = true;
    const answer = put(sent).then(
      () => "saved" as const,
      () => "refused" as const
    );
    void settleWithin(answer, SAVE_TIMEOUT_MS, "timedOut" as const).then(outcome => {
      busy.current = false;
      if (outcome === "saved") stored.current = sent;
      else show(stored.current);
      if (outcome === "timedOut") {
        notification.saveUnconfirmed();
        readDue.current = true;
        void answer.then(() => {
          readDue.current = true;
          next();
        });
      }
      next();
    });
  };

  function next() {
    if (busy.current) return;
    if (readDue.current) read();
    else if (!sameIds(wanted.current, stored.current)) send();
  }

  const change = (ids: number[]) => {
    changes.current += 1;
    show(ids);
    next();
  };

  return {
    checked,
    toggle: (id: number) => change(toggled(wanted.current, id)),
    add: (id: number) => change(wanted.current.includes(id) ? wanted.current : [...wanted.current, id]),
  };
}
