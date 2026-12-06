import { CORE_SCHEMA, load, timestampTag } from "js-yaml";

const FRONT_MATTER_SCHEMA = CORE_SCHEMA.withTags(timestampTag);

export function loadFrontMatter(text) {
  return text.trim() ? (load(text, { schema: FRONT_MATTER_SCHEMA }) ?? {}) : {};
}
