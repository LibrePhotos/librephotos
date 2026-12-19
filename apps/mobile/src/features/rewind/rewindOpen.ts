type Navigator = Readonly<{ push: (href: { pathname: "/rewind"; params: { year: string } }) => void }>;

const shown = { open: false };

export function rewindIsOpen(): boolean {
  return shown.open;
}

export function markRewindOpen(open: boolean): void {
  shown.open = open;
}

export function openRewind(router: Navigator, year: number): boolean {
  if (shown.open) return false;
  shown.open = true;
  router.push({ pathname: "/rewind", params: { year: String(year) } });
  return true;
}
