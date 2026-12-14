const agent = navigator.userAgent;

export const isWindows = agent.includes("Windows");
export const isMac = agent.includes("Mac OS X") || agent.includes("Macintosh");
export const isLinux = !isWindows && !isMac;
