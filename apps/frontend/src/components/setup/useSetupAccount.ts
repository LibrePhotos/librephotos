import { useState } from "react";
import { ApiError } from "../../api_client/api";
import { useEnterOwnComputerMutation, useLoginMutation, useSignUpMutation } from "../../api_client/auth";
import { refusalOf } from "../../api_client/ownerCheck";
import { reportSignupError } from "../../util/apiErrors";
import { browserTimeZone } from "../../util/browserTimeZone";
import { forgetOpenKey, readOpenKey } from "../../util/storage";
import { splitName } from "./setupName";

type Options = Readonly<{
  onSignedIn: () => void;
  onAlreadySetUp: () => void;
  onPasswordNeeded: () => void;
  onCannotAsk: () => void;
}>;

export function useSetupAccount({ onSignedIn, onAlreadySetUp, onPasswordNeeded, onCannotAsk }: Options) {
  const { mutate: signUp, isPending: isSigningUp, error } = useSignUpMutation({ reportsErrors: true });
  const { mutate: signIn, isPending: isSigningIn } = useLoginMutation({ navigateOnSuccess: false });
  const { mutate: enter, isPending: isEntering } = useEnterOwnComputerMutation();
  const [createdUsername, setCreatedUsername] = useState<string | null>(null);

  const reportRefusal = (error: unknown) => {
    const code = error instanceof ApiError ? error.serverCode : null;
    if (code === "password_needed") {
      forgetOpenKey();
      onPasswordNeeded();
      return;
    }
    const refusal = refusalOf(error);
    if (refusal !== null) {
      if (refusal === "unavailable") onCannotAsk();
      return;
    }
    reportSignupError(error);
    if (code === "setup_done") onAlreadySetUp();
  };

  const createWithPassword = (name: string, password: string) => {
    const signInAs = (username: string) => signIn({ username, password, remember_me: true }, { onSuccess: onSignedIn });
    if (createdUsername !== null) {
      signInAs(createdUsername);
      return;
    }
    signUp(
      { ...splitName(name), password, default_timezone: browserTimeZone() },
      {
        onSuccess: ({ username }) => {
          setCreatedUsername(username);
          signInAs(username);
        },
        onError: reportRefusal,
      }
    );
  };

  const createWithoutPassword = (name: string, isAsking: boolean) => {
    const key = readOpenKey() ?? "";
    signUp(
      {
        ...splitName(name),
        open_key: key,
        default_timezone: browserTimeZone(),
        ...(isAsking ? { ask_each_time: true } : {}),
      },
      {
        onSuccess: () => {
          forgetOpenKey();
          enter(key, { onSuccess: onSignedIn, onError: onAlreadySetUp });
        },
        onError: reportRefusal,
      }
    );
  };

  return {
    createWithPassword,
    createWithoutPassword,
    isCreated: createdUsername !== null,
    isSigningUp,
    refusal: refusalOf(error),
    isPending: isSigningUp || isSigningIn || isEntering,
  };
}
