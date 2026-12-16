const agent = navigator.userAgent;

export const isWindows = agent.includes("Windows");
export const isMac = agent.includes("Mac OS X") || agent.includes("Macintosh");
export const isLinux = !isWindows && !isMac;

export function pickerExtensions(extensions: string[], caseMatters: boolean): string[] {
  return caseMatters ? [...extensions, ...extensions.map(e => e.toUpperCase())] : extensions;
}
