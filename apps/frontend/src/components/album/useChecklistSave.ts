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
  refresh?: () => Promise<readonly number[] | undefined>
) {
  const [checked, setChecked] = useState<number[]>(() => [...initial]);
  const stored = useRef<number[]>([...initial]);
  const wanted = useRef<number[]>([...initial]);
  const sending = useRef(false);

  const flush = () => {
    if (sending.current || sameIds(wanted.current, stored.current)) return;
    const sent = wanted.current;
    sending.current = true;
    let timedOut = false;
    void settleWithin(
      put(sent).then(() => true),
      SAVE_TIMEOUT_MS,
      false,
      () => {
        timedOut = true;
        notification.saveUnconfirmed();
        const atTimeout = wanted.current;
        void refresh?.().then(
          fresh => {
            if (!fresh) return;
            stored.current = [...fresh];
            if (sameIds(wanted.current, atTimeout)) {
              wanted.current = [...fresh];
              setChecked([...fresh]);
            }
          },
          () => undefined
        );
      }
    ).then(saved => {
      sending.current = false;
      if (saved) {
        stored.current = sent;
        flush();
        return;
      }
      if (!timedOut) {
        wanted.current = stored.current;
        setChecked(stored.current);
      }
    });
  };

  const change = (next: number[]) => {
    wanted.current = next;
    setChecked(next);
    flush();
  };

  return {
    checked,
    toggle: (id: number) => change(toggled(wanted.current, id)),
    add: (id: number) => change(wanted.current.includes(id) ? wanted.current : [...wanted.current, id]),
  };
}
