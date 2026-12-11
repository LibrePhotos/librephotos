let ask = true;

export function asksBeforeDelete(): boolean {
  return ask;
}

export function stopAskingBeforeDelete(): void {
  ask = false;
}
