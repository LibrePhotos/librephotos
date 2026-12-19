import { loadFrontMatter } from "./front-matter.mjs";
import ts from "typescript";

const EM_DASH = String.fromCharCode(0x2014);
const FREE_FRONT_MATTER = new Set(["title", "description", "sidebar_label"]);
const FREE_ATTRIBUTES = new Set(["alt", "title", "caption", "aria-label"]);
const FIXED_PROPERTIES = new Set([
  "slug",
  "to",
  "href",
  "src",
  "id",
  "kind",
  "since",
  "version",
  "className",
  "width",
  "height",
  "phone",
  "filled",
  "plainHref",
]);

function lines(text) {
  return text.replace(/\r\n?/g, "\n");
}

export function splitFrontMatter(text) {
  const normalized = lines(text);
  const match = /^---\n([\s\S]*?)\n---\n/.exec(normalized);
  if (!match) {
    return { data: {}, body: normalized, offset: 0 };
  }
  return {
    data: loadFrontMatter(match[1]),
    body: normalized.slice(match[0].length),
    offset: match[0].split("\n").length - 1,
  };
}

function splitCode(body) {
  const blocks = [];
  const prose = [];
  let open = null;
  for (const line of body.split("\n")) {
    if (open) {
      const close = new RegExp(`^\\s*${open.marker[0]}{${open.marker.length},}\\s*$`);
      if (close.test(line)) {
        blocks.push(open.lines.join("\n"));
        open = null;
      } else {
        open.lines.push(line.startsWith(open.indent) ? line.slice(open.indent.length) : line.trimStart());
      }
      prose.push("");
      continue;
    }
    const fence = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      open = { indent: fence[1], marker: fence[2], lines: [fence[3].trim()] };
      prose.push("");
      continue;
    }
    prose.push(line);
  }
  if (open) {
    blocks.push(open.lines.join("\n"));
  }
  return { blocks, prose: prose.join("\n") };
}

function takeInlineCode(prose) {
  const code = [];
  const rest = prose.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_match, _ticks, inner) => {
    code.push(inner.trim());
    return "\u0000";
  });
  return { code, rest };
}

function headingIds(prose) {
  const ids = [];
  for (const line of prose.split("\n")) {
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (heading) {
      const id = /\{#([^}\s]+)\}$/.exec(heading[2]);
      ids.push(`${heading[1]} ${id ? `{#${id[1]}}` : "(no id)"}`);
    }
  }
  return ids;
}

function admonitions(prose) {
  const found = [];
  for (const line of prose.split("\n")) {
    const admonition = /^\s*:::\s*([A-Za-z][\w-]*)?/.exec(line);
    if (admonition) {
      found.push(admonition[1] ?? ":::");
    }
  }
  return found;
}

function linkTargets(prose) {
  const links = [];
  const images = [];
  for (const match of prose.matchAll(/(!?)\[(?:[^\[\]]|\[[^\]]*\])*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    (match[1] ? images : links).push(match[2]);
  }
  for (const match of prose.matchAll(/^\s*\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+.*)?$/gm)) {
    links.push(match[1]);
  }
  for (const match of prose.matchAll(/<(https?:\/\/[^>\s]+)>/g)) {
    links.push(match[1]);
  }
  return { links, images };
}

function webAddresses(prose) {
  return [...prose.matchAll(/https?:\/\/[^\s<>()[\]"'`]+/g)].map((match) => match[0].replace(/[.,;:!?]+$/, ""));
}

function tags(prose) {
  const found = [];
  const tag =
    /<(\/?)([A-Za-z][\w.:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\}))?)*)\s*(\/?)>/g;
  for (const match of prose.matchAll(tag)) {
    if (match[2].includes(":") && !match[3]) {
      continue;
    }
    const attributes = [...match[3].matchAll(/([^\s=>/]+)(?:\s*=\s*("[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\}))?/g)]
      .map(([, name, value]) =>
        FREE_ATTRIBUTES.has(name) ? `${name}=…` : value === undefined ? name : `${name}=${value}`,
      )
      .sort();
    found.push(`<${match[1]}${match[2]}${attributes.length ? ` ${attributes.join(" ")}` : ""}${match[4]}>`);
  }
  return found;
}

function sortedDifference(source, translation) {
  const count = new Map();
  for (const item of source) {
    count.set(item, (count.get(item) ?? 0) + 1);
  }
  for (const item of translation) {
    count.set(item, (count.get(item) ?? 0) - 1);
  }
  const missing = [];
  const extra = [];
  for (const [item, n] of count) {
    for (let i = 0; i < Math.abs(n); i++) {
      (n > 0 ? missing : extra).push(item);
    }
  }
  return { missing, extra };
}

function compareBags(what, source, translation) {
  const { missing, extra } = sortedDifference(source, translation);
  return [
    ...missing.map((item) => `${what} missing or changed: ${item}`),
    ...extra.map((item) => `${what} added or changed: ${item}`),
  ];
}

function compareSequences(what, source, translation) {
  const length = Math.max(source.length, translation.length);
  for (let i = 0; i < length; i++) {
    if (source[i] !== translation[i]) {
      return [`${what} ${i + 1} differs: English ${source[i] ?? "(none)"}, translation ${translation[i] ?? "(none)"}`];
    }
  }
  return [];
}

function compareFrontMatter(source, translation) {
  const problems = [];
  const keys = new Set([...Object.keys(source), ...Object.keys(translation)]);
  for (const key of keys) {
    if (!(key in translation)) {
      problems.push(`front matter key missing: ${key}`);
    } else if (!(key in source)) {
      problems.push(`front matter key added: ${key}`);
    } else if (!FREE_FRONT_MATTER.has(key) && JSON.stringify(source[key]) !== JSON.stringify(translation[key])) {
      problems.push(`front matter ${key} changed: keep ${JSON.stringify(source[key])}`);
    }
  }
  return problems;
}

function emDashes(text, offset) {
  return text
    .split("\n")
    .flatMap((line, i) =>
      line.includes(EM_DASH) ? [`em dash on line ${offset + i + 1}: use a colon, a comma or a full stop`] : [],
    );
}

function frontMatterEmDashes(data) {
  return Object.entries(data)
    .filter(([key, value]) => FREE_FRONT_MATTER.has(key) && typeof value === "string" && value.includes(EM_DASH))
    .map(([key]) => `em dash in the front matter ${key}: use a colon, a comma or a full stop`);
}

function markdownParts(text) {
  const { data, body, offset } = splitFrontMatter(text);
  const { blocks, prose: withInline } = splitCode(body);
  const { code, rest } = takeInlineCode(withInline);
  return {
    data,
    offset,
    blocks,
    code,
    prose: rest,
    ...linkTargets(rest),
    urls: webAddresses(rest),
    ids: headingIds(rest),
    admonitions: admonitions(rest),
    tags: tags(rest),
  };
}

export function compareMarkdown(sourceText, translationText) {
  let source;
  let translation;
  try {
    source = markdownParts(sourceText);
    translation = markdownParts(translationText);
  } catch (error) {
    return [`cannot read the front matter: ${error.message}`];
  }
  return [
    ...compareFrontMatter(source.data, translation.data),
    ...compareSequences("heading", source.ids, translation.ids),
    ...compareSequences("code block", source.blocks, translation.blocks),
    ...compareBags("inline code", source.code, translation.code),
    ...compareBags("link target", source.links, translation.links),
    ...compareBags("image", source.images, translation.images),
    ...compareBags("web address", source.urls, translation.urls),
    ...compareSequences("admonition", source.admonitions, translation.admonitions),
    ...compareBags("component or tag", source.tags, translation.tags),
    ...frontMatterEmDashes(translation.data),
    ...emDashes(translation.prose, translation.offset),
  ];
}

export function headingsWithoutId(text) {
  const { body, offset } = splitFrontMatter(text);
  const { prose } = splitCode(body);
  return prose.split("\n").flatMap((line, i) => {
    const heading = /^(#{2,6})\s+(.*?)\s*$/.exec(line);
    return heading && !/\{#[^}\s]+\}$/.test(heading[2])
      ? [`line ${offset + i + 1}: heading "${heading[2]}" needs an explicit {#id} (bun run write-heading-ids)`]
      : [];
  });
}

export function placeholders(message) {
  return [...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

export function compareMessages(defaults, translated, { themePrefix = "theme." } = {}) {
  const problems = [];
  for (const [id, entry] of Object.entries(translated)) {
    const message = typeof entry === "string" ? entry : entry?.message;
    if (typeof message !== "string") {
      problems.push(`${id}: no message`);
      continue;
    }
    if (message.includes(EM_DASH)) {
      problems.push(`${id}: em dash, use a colon, a comma or a full stop`);
    }
    if (!(id in defaults)) {
      if (!id.startsWith(themePrefix)) {
        problems.push(`${id}: no such id in the source, remove it`);
      }
      continue;
    }
    const want = placeholders(defaults[id]);
    const have = placeholders(message);
    if (want.join(",") !== have.join(",")) {
      problems.push(`${id}: placeholders {${want.join("}, {")}} expected, found {${have.join("}, {")}}`);
    }
  }
  return problems;
}

export function compareThemeFile(name, translated) {
  const problems = compareMessages({}, translated, { themePrefix: "" });
  if (name.endsWith("footer.json") && "copyright" in translated) {
    problems.push("copyright: leave it out, the build fills in the current year");
  }
  return problems;
}

function nodeText(node, sourceFile) {
  return node.getText(sourceFile);
}

function isBlankJsx(node) {
  if (ts.isJsxText(node)) {
    return true;
  }
  return (
    ts.isJsxExpression(node) &&
    node.expression !== undefined &&
    ts.isStringLiteral(node.expression) &&
    node.expression.text.trim() === ""
  );
}

function propertyName(node, sourceFile) {
  return node.name ? nodeText(node.name, sourceFile).replace(/^["']|["']$/g, "") : "";
}

function skeleton(text, fileName) {
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const strings = [];
  const visit = (node, fixed) => {
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    if (ts.isJsxText(node)) {
      strings.push({ text: node.text, line });
      return;
    }
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      strings.push({ text: node.text, line });
      out.push({ key: fixed ? `string ${JSON.stringify(node.text)}` : "string", line });
      return;
    }
    if (ts.isPropertyAssignment(node) && propertyName(node, sourceFile) === "alt" && ts.isStringLiteral(node.initializer)) {
      strings.push({ text: node.initializer.text, line });
      return;
    }
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isNumericLiteral(node)) {
      out.push({ key: `${ts.SyntaxKind[node.kind]} ${node.text}`, line });
      return;
    }
    if (node.kind >= ts.SyntaxKind.FirstToken && node.kind <= ts.SyntaxKind.LastToken) {
      out.push({ key: ts.SyntaxKind[node.kind], line });
      return;
    }
    out.push({ key: ts.SyntaxKind[node.kind], line });
    let childFixed = fixed;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isCallExpression(node)) {
      childFixed = true;
    } else if (ts.isPropertyAssignment(node)) {
      childFixed = fixed || FIXED_PROPERTIES.has(propertyName(node, sourceFile));
    } else if (ts.isJsxAttribute(node)) {
      childFixed = !FREE_ATTRIBUTES.has(propertyName(node, sourceFile));
    }
    const children = ts.isJsxElement(node) || ts.isJsxFragment(node) ? node.getChildren(sourceFile) : null;
    if (children) {
      for (const child of children) {
        if (child.kind === ts.SyntaxKind.SyntaxList) {
          for (const item of child.getChildren(sourceFile)) {
            if (isBlankJsx(item)) {
              if (ts.isJsxText(item)) {
                visit(item, childFixed);
              }
              continue;
            }
            visit(item, childFixed);
          }
        } else {
          visit(child, childFixed);
        }
      }
      return;
    }
    ts.forEachChild(node, (child) => visit(child, childFixed));
  };
  ts.forEachChild(sourceFile, (child) => visit(child, false));
  const diagnostics = sourceFile.parseDiagnostics ?? [];
  return { out, strings, errors: diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")) };
}

export function compareTsx(sourceText, translationText) {
  const source = skeleton(sourceText, "source.tsx");
  const translation = skeleton(translationText, "translation.tsx");
  if (translation.errors.length) {
    return translation.errors.map((e) => `does not parse: ${e}`);
  }
  const problems = [];
  const length = Math.max(source.out.length, translation.out.length);
  for (let i = 0; i < length; i++) {
    const a = source.out[i];
    const b = translation.out[i];
    if (a?.key !== b?.key) {
      problems.push(
        `code differs from the English file: English line ${a?.line ?? "end"} has ${a?.key ?? "nothing"}, translation line ${b?.line ?? "end"} has ${b?.key ?? "nothing"}. Change only the text in quotes and between tags.`,
      );
      break;
    }
  }
  for (const { text, line } of translation.strings) {
    if (text.includes(EM_DASH)) {
      problems.push(`em dash on line ${line}: use a colon, a comma or a full stop`);
    }
  }
  return problems;
}

export function compareRoadmapText(ids, text) {
  const known = new Set(ids);
  const problems = [];
  for (const [id, entry] of Object.entries(text)) {
    if (!known.has(id)) {
      problems.push(`${id}: no roadmap item with this id, remove it`);
      continue;
    }
    const keys = Object.keys(entry ?? {})
      .sort()
      .join(",");
    if (keys !== "body,title" || typeof entry.title !== "string" || typeof entry.body !== "string") {
      problems.push(`${id}: needs exactly "title" and "body" text`);
      continue;
    }
    if (entry.title.includes(EM_DASH) || entry.body.includes(EM_DASH)) {
      problems.push(`${id}: em dash, use a colon, a comma or a full stop`);
    }
  }
  return problems;
}
