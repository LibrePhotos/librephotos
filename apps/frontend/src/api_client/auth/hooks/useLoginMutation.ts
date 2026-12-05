import { authKeys, endpoints, type LoginPost, type LoginResponse } from "@librephotos/api-client";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { apiClient } from "../../api";
import { setAuthCookie } from "../../authCookies";
import { mutationErrorMeta } from "../../mutationErrors";
import { beginSession } from "../../session";

function keepSession(tokens: LoginResponse): LoginResponse {
  beginSession(tokens.refresh);
  setAuthCookie("access", tokens.access);
  setAuthCookie("refresh", tokens.refresh);
  return tokens;
}

function showSignedIn(queryClient: QueryClient): void {
  queryClient.setQueryData(authKeys.isAuthenticated(), true);
  void queryClient.invalidateQueries();
}

const login = async (credentials: LoginPost) => keepSession(await endpoints.login(apiClient, credentials));

export const useEnterOwnComputerMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (key: string) => keepSession(await endpoints.enterOwnComputer(apiClient, key)),
    onSuccess: () => showSignedIn(queryClient),
    meta: mutationErrorMeta({ reportsErrors: true }),
  });
};

type UseLoginOptions = {
  navigateOnSuccess?: boolean;
  /**
   * Where to go after signing in: the page that sent the visitor to /login.
   * Anything but a path on this origin is ignored. Defaults to the timeline.
   */
  redirectTo?: string;
};

/**
 * The router does a full page load to any href that parses as a URL, so an
 * unchecked redirect target would forward the visitor to another site. The
 * login route checks it already; this keeps the next caller safe as well.
 */
function isSameOriginPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return false;
  }
  try {
    return new URL(value, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

export const useLoginMutation = (options?: UseLoginOptions) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const navigateOnSuccess = options?.navigateOnSuccess ?? true;

  return useMutation({
    mutationFn: login,
    onSuccess: () => {
      showSignedIn(queryClient);
      if (navigateOnSuccess && options?.redirectTo && isSameOriginPath(options.redirectTo)) {
        // As an href, so the query string of the page left behind survives
        // (`to` takes a route path only).
        navigate({ href: options.redirectTo });
      } else if (navigateOnSuccess) {
        navigate({ to: "/" });
      }
    },
    // No "could not save" toast: wrong credentials are reported by api.ts (401), and a backend that is
    // down or still starting gets BackendStatusGate's screen (#2310), which replaced the old
    // "try again in a few minutes" toast.
    meta: mutationErrorMeta({ reportsErrors: true }),
  });
};
