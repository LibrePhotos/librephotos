const LONGEST = 150;

export function splitName(typed: string): { first_name: string; last_name: string } {
  const words = typed.trim().split(/\s+/);
  const last = words.length > 1 ? (words.pop() ?? "") : "";
  return { first_name: words.join(" ").slice(0, LONGEST), last_name: last.slice(0, LONGEST) };
}
