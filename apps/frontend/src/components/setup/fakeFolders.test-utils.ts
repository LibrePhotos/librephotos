import type { DirTree, FolderKind } from "@librephotos/api-client";
import { ApiError } from "../../api_client/apiError";

type Top = { path: string; title: string; kind: FolderKind };

export function fakeFolders(tops: Top[], separator = "/") {
  const known = new Set<string>();
  const problems: Record<string, string> = {};
  const trimmed = (path: string) => (path.endsWith(separator) ? path.slice(0, -1) : path);
  const spelled = (path: string) =>
    separator === "/" ? path : path.replaceAll("/", separator).replace(/^[a-z]:/, drive => drive.toUpperCase());
  const isIn = (path: string, parent: string) =>
    `${trimmed(path)}${separator}`.toLowerCase().startsWith(`${trimmed(parent)}${separator}`.toLowerCase());

  const server = {
    tops,
    problems,
    add: (...paths: string[]) => {
      for (const path of paths) {
        const parts = path.split(separator);
        parts.forEach((_, index) => known.add(parts.slice(0, index + 1).join(separator)));
      }
    },
    get: (endpoint: string): Promise<unknown> => {
      const query = new URLSearchParams(endpoint.split("?")[1]);
      const path = spelled(query.get("path") ?? "");
      if (!path) return Promise.resolve(server.tops.map(top => topNode(top, spelled(query.get("open") ?? ""))));
      const code = problemWith(path);
      if (code) {
        return Promise.reject(new ApiError("refused", 404, "refused", endpoint, { errors: [{ code, message: "x" }] }));
      }
      return Promise.resolve([node(path, title(path), childrenOf(path))]);
    },
  };

  const title = (path: string) => trimmed(path).split(separator).pop() ?? "";
  const node = (absolute_path: string, name: string, children: DirTree[]): DirTree => ({
    absolute_path,
    title: name,
    children,
  });
  const childrenOf = (path: string, open = ""): DirTree[] =>
    [...known]
      .filter(each => isIn(each, path) && trimmed(each) !== trimmed(path))
      .filter(each => !each.slice(trimmed(path).length + 1).includes(separator))
      .sort()
      .map(each => node(each, title(each), open && isIn(open, each) ? childrenOf(each, open) : []));
  const topNode = (top: Top, open: string): DirTree => ({
    ...node(top.path, top.title, open && isIn(open, top.path) ? childrenOf(top.path, open) : []),
    kind: top.kind,
  });
  const problemWith = (path: string) => {
    if (problems[path]) return problems[path];
    if (!server.tops.some(top => isIn(path, top.path))) return "drive_not_connected";
    const exists =
      server.tops.some(top => trimmed(top.path) === trimmed(path)) ||
      [...known].some(each => each.toLowerCase() === path.toLowerCase());
    return exists ? null : "folder_missing";
  };
  return server;
}
