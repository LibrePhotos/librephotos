import { useState } from "react";
import { ApiError } from "../../api_client/api";
import { useEnterOwnComputerMutation, useLoginMutation, useSignUpMutation } from "../../api_client/auth";
import { reportSignupError } from "../../util/apiErrors";
import { forgetOpenKey, readOpenKey } from "../../util/storage";
import { splitName } from "./setupName";

type Options = Readonly<{
  onSignedIn: () => void;
  onAlreadySetUp: () => void;
  onPasswordNeeded: () => void;
}>;

export function useSetupAccount({ onSignedIn, onAlreadySetUp, onPasswordNeeded }: Options) {
  const { mutate: signUp, isPending: isSigningUp } = useSignUpMutation({ reportsErrors: true });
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
    reportSignupError(error);
    if (code === "setup_done") onAlreadySetUp();
  };

  const createWithPassword = (name: string, password: string) => {
    const signInAs = (username: string) => signIn({ username, password }, { onSuccess: onSignedIn });
    if (createdUsername !== null) {
      signInAs(createdUsername);
      return;
    }
    signUp(
      { ...splitName(name), password },
      {
        onSuccess: ({ username }) => {
          setCreatedUsername(username);
          signInAs(username);
        },
        onError: reportRefusal,
      }
    );
  };

  const createWithoutPassword = (name: string) => {
    const key = readOpenKey() ?? "";
    signUp(
      { ...splitName(name), open_key: key },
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
    isPending: isSigningUp || isSigningIn || isEntering,
  };
}
