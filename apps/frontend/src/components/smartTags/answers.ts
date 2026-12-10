import type { SmartTagReview } from "@librephotos/api-client";

export type SuggestionAnswer = "yes" | "no";
export type Answers = Readonly<Record<string, SuggestionAnswer>>;

export function nextAnswer(answer: SuggestionAnswer | undefined): SuggestionAnswer | undefined {
  if (answer === undefined) return "yes";
  if (answer === "yes") return "no";
  return undefined;
}

export function reviewOf(answers: Answers): SmartTagReview {
  const entries = Object.entries(answers);
  return {
    confirmed: entries.filter(([, answer]) => answer === "yes").map(([hash]) => hash),
    rejected: entries.filter(([, answer]) => answer === "no").map(([hash]) => hash),
  };
}
