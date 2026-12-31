import React, { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../../api_client/faces/types";
import { sharedGroup } from "../sharedNames.test-utils";
import { useFaceFocus } from "./useFaceFocus";
import type { ReturnedName } from "./useSharedNames";

const GERDA = sharedGroup(50, "Gerda", 2);
const OTTO = sharedGroup(51, "Otto", 1);
const UNLOADED = { ...GERDA, faces: [] };
const nowhere = () => {};

type Props = Readonly<{ groups: readonly CompletePersonFace[]; returned?: ReturnedName; dialog?: boolean }>;

function Host({ groups, returned, dialog }: Props) {
  const container = useRef<HTMLDivElement>(null);
  useFaceFocus(container, nowhere, groups, returned ?? null);
  return (
    <>
      <button type="button" id="elsewhere" />
      {dialog && <div role="dialog" aria-modal="true" />}
      <div ref={container}>
        {groups.map(group => (
          <div key={group.id} data-group-id={group.id}>
            <button type="button" data-answer="yes" id={`yes-${group.id}`} />
          </div>
        ))}
      </div>
    </>
  );
}

let root: Root;
const render = (props: Props) => act(async () => root.render(<Host {...props} />));
const focused = () => document.activeElement?.id;

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(async () => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await render({ groups: [OTTO] });
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

describe("the focus after Undo of a shared name", () => {
  const returned = { groupId: 50 };

  it("goes to the Yes of the card that came back, once its faces are there", async () => {
    await render({ groups: [OTTO], returned });
    await render({ groups: [UNLOADED, OTTO], returned });
    expect(focused()).toBe("");

    await render({ groups: [GERDA, OTTO], returned });
    expect(focused()).toBe("yes-50");
  });

  it("goes there at once when the card had never left", async () => {
    await render({ groups: [GERDA, OTTO] });
    await render({ groups: [GERDA, OTTO], returned });
    expect(focused()).toBe("yes-50");
  });

  it("is left where the user put it meanwhile", async () => {
    await render({ groups: [OTTO], returned });
    document.getElementById("elsewhere")?.focus();
    await render({ groups: [GERDA, OTTO], returned });
    expect(focused()).toBe("elsewhere");
  });

  it("does not leave an open dialog", async () => {
    await render({ groups: [GERDA, OTTO], returned, dialog: true });
    expect(focused()).toBe("");
  });
});
