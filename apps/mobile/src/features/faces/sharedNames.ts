import { ApiError, NamedPerson, type NameSuggestion } from "@librephotos/api-client";
import type { FaceAnswers } from "./faceTabs";

export type SharedCard = NameSuggestion;

export type NamedEntry = Readonly<{ key: number; suggestionId: number; person: NamedPerson; made: boolean; undone: boolean }>;

export type NamedMemory = readonly NamedEntry[];

export type Choice = Readonly<{ personId?: number; newName?: string }>;

export type AcceptTarget = Readonly<{ name: string } | { personId: number }>;

function latest(memory: NamedMemory, suggestionId: number, undone: boolean): NamedEntry | undefined {
  const matching = memory.filter((entry) => entry.suggestionId === suggestionId && entry.undone === undone);
  return matching[matching.length - 1];
}

export function chosenPerson(memory: NamedMemory, suggestionId: number): NamedPerson | undefined {
  return latest(memory, suggestionId, false)?.person;
}

export function leftoverPerson(memory: NamedMemory, suggestionId: number): NamedPerson | undefined {
  return latest(memory, suggestionId, true)?.person;
}

export function askAbout(card: SharedCard, memory: NamedMemory): NamedPerson | null {
  const existing = card.existing_person;
  if (existing === null || chosenPerson(memory, card.id) !== undefined) return null;
  return leftoverPerson(memory, card.id)?.id === existing.id ? null : existing;
}

export function shownName(card: SharedCard, memory: NamedMemory): string {
  return chosenPerson(memory, card.id)?.name ?? card.name;
}

export function acceptTarget(card: SharedCard, memory: NamedMemory, choice: Choice): AcceptTarget {
  if (choice.personId !== undefined) return { personId: choice.personId };
  if (choice.newName !== undefined) return { name: choice.newName };
  const earlier = chosenPerson(memory, card.id) ?? leftoverPerson(memory, card.id);
  return earlier ? { personId: earlier.id } : { name: card.name };
}

export function makesPerson(card: SharedCard, memory: NamedMemory, choice: Choice): boolean {
  if (choice.personId !== undefined || choice.newName !== undefined) return false;
  return chosenPerson(memory, card.id) === undefined;
}

export function remembered(memory: NamedMemory, entry: NamedEntry): NamedMemory {
  return [...memory, entry];
}

export function undoneIn(memory: NamedMemory, key: number): NamedMemory {
  return memory.flatMap((entry) => {
    if (entry.key !== key) return [entry];
    return entry.made ? [{ ...entry, undone: true }] : [];
  });
}

export function forgotten(memory: NamedMemory, suggestionId: number): NamedMemory {
  return memory.filter((entry) => entry.suggestionId !== suggestionId);
}

export function nameTakenBy(error: unknown): NamedPerson | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.serverCode !== "name_taken") return null;
  const { body } = error;
  if (typeof body !== "object" || body === null || !("errors" in body) || !Array.isArray(body.errors)) return null;
  const entry: unknown = body.errors[0];
  const existing = typeof entry === "object" && entry !== null && "existing_person" in entry ? entry.existing_person : null;
  return NamedPerson.safeParse(existing).data ?? null;
}

export function isGone(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export function isRefused(error: unknown): boolean {
  return error instanceof ApiError && error.status < 500;
}

export function firstName(user: SharedCard["from"]): string {
  return user.first_name.trim() || user.username;
}

export function pickedCard(cards: readonly SharedCard[], sharedPick: number | null, personPicked: boolean): SharedCard | null {
  if (cards.length === 0) return null;
  if (sharedPick !== null) return cards.find((card) => card.id === sharedPick) ?? cards[0];
  return personPicked ? null : cards[0];
}

export function sharedAnswers(name: string): FaceAnswers {
  return { confirmAs: name, reject: "person", naming: true, remove: true, restore: false };
}
