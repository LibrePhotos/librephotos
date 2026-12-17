const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function newId(prefix: string, taken: ReadonlySet<string>, random: () => number = Math.random): string {
  for (;;) {
    let id = prefix;
    for (let i = 0; i < 8; i++) id += ALPHABET[Math.floor(random() * ALPHABET.length)] ?? "0";
    if (!taken.has(id)) return id;
  }
}
