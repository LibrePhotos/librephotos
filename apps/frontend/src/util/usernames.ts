const MAX_LENGTH = 150;

export function foldedUsername(name: string): string {
  return (name.length > MAX_LENGTH ? name : name.normalize("NFKC")).toLowerCase();
}

export function sameUsername(left: string, right: string): boolean {
  return foldedUsername(left) === foldedUsername(right);
}
