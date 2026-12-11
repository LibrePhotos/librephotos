import type { SmartTagReview, SmartTagSuggestions } from "@librephotos/api-client";
import type { LightboxItem } from "../lightbox/lightbox.types";

export type SuggestionAnswer = "yes" | "no";
export type Answers = Readonly<Record<string, SuggestionAnswer>>;
export type RoundItem = LightboxItem & Readonly<{ score: number }>;

export function roundItems(suggestions: SmartTagSuggestions): RoundItem[] {
  return suggestions.results.map(result => ({
    id: result.image_hash,
    image_hash: result.image_hash,
    ...(result.video ? { type: "video" } : {}),
    score: result.score,
  }));
}

export function isRoundItem(item: LightboxItem): item is RoundItem {
  return "score" in item;
}

export function nextOpen(items: readonly RoundItem[], answeredId: string, answers: Answers): RoundItem | undefined {
  const at = items.findIndex(item => item.id === answeredId);
  if (at === -1) return undefined;
  const open = (item: RoundItem) => item.id !== answeredId && answers[item.id] === undefined;
  return items.slice(at + 1).find(open) ?? items.slice(0, at).find(open);
}

export function reviewOf(imageHash: string, answer: SuggestionAnswer): SmartTagReview {
  return answer === "yes" ? { confirmed: [imageHash], rejected: [] } : { confirmed: [], rejected: [imageHash] };
}

export function tally(answers: Answers): Readonly<{ yes: number; no: number }> {
  const values = Object.values(answers);
  return { yes: values.filter(answer => answer === "yes").length, no: values.filter(answer => answer === "no").length };
}
