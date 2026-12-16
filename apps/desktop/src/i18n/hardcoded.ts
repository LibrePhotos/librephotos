import ts from "typescript";

export type HardcodedText = { path: string; line: number; text: string };

const TEXT_ATTRIBUTES = new Set([
  "title",
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "placeholder",
  "alt",
  "label",
  "description",
  "hint",
  "heading",
  "message",
  "text",
  "tooltip",
  "confirmLabel",
  "cancelLabel",
  "emptyText",
  "subtitle",
  "caption",
  "detail",
  "data-tip",
]);

const TEXT_PROPERTIES = new Set([...TEXT_ATTRIBUTES, "ariaLabel", "body"]);
const TEXT_NAME = /(label|title|text|tip|hint|placeholder|caption|message|heading|description)$/i;
const ERROR_TYPES = new Set(["Error", "TypeError", "RangeError"]);

const isTextName = (name: string, known: ReadonlySet<string>) => known.has(name) || TEXT_NAME.test(name);

const MESSAGE_CALLS = new Set(["notify", "push", "setError", "setMessage"]);
const TRANSLATION_CALLS = new Set(["t", "useTranslation", "Trans"]);
const MATCHING_CALLS = new Set(["includes", "startsWith", "endsWith", "test", "match", "indexOf", "querySelector", "querySelectorAll", "closest", "matchMedia"]);

const HAS_WORD = /\p{L}[^]*\p{L}/u;
const STORED_CONSTANT = /^[A-Z][A-Z0-9_]*_MARKERS?$/;
const KEY =/^[a-z][\w-]*(?:\.[\w-]+)+$/i;
const SENTENCE = /^\s*["'(]?\p{Lu}\p{Ll}+(?:[-'’]\p{L}+)*["')]?[ ,:]+[^]*\p{Ll}/u;
const PLAIN_WORDS = /^\s*(?:["'(]?\p{Ll}+(?:[-'’]\p{L}+)*["')]?|\$\{\})(?:[ ,:]+(?:["'(]?\p{L}+(?:[-'’]\p{L}+)*["')]?|\$\{\}))+[ .,:;!?…]*$/u;
const WORD = /^\s*\p{Lu}\p{Ll}+/u;

const isSentence = (text: string) => SENTENCE.test(text) || (PLAIN_WORDS.test(text) && text.trim().split(/\s+/).length >= 3);

function calleeName(call: ts.CallExpression | ts.NewExpression): string | null {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

function calleeObject(call: ts.CallExpression): string | null {
  const callee = call.expression;
  return ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) ? callee.expression.text : null;
}

type Context = "attribute" | "child" | "property" | "returned" | "code" | "ignored";

function contextOf(node: ts.Node): Context {
  let child: ts.Node = node;
  let parent = node.parent;
  while (parent) {
    if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isLiteralTypeNode(parent) || ts.isTypeNode(parent)) return "ignored";
    if (ts.isCallExpression(parent) && parent.arguments.some(arg => arg === child)) {
      const name = calleeName(parent);
      if (calleeObject(parent) === "console") return "ignored";
      if (name && (TRANSLATION_CALLS.has(name) || MATCHING_CALLS.has(name))) return "ignored";
      if (name && MESSAGE_CALLS.has(name)) return parent.arguments[0] === child ? "property" : "code";
    }
    if (ts.isBinaryExpression(parent)) {
      const op = parent.operatorToken.kind;
      if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken) return "ignored";
    }
    if (ts.isCaseClause(parent) && parent.expression === child) return "ignored";
    if (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) return "ignored";
    if (ts.isPropertyAssignment(parent) && parent.name === child) return "ignored";
    if (ts.isJsxAttribute(parent)) {
      const name = parent.name.getText();
      if (name === "className") return "ignored";
      return isTextName(name, TEXT_ATTRIBUTES) ? "attribute" : "code";
    }
    if (ts.isJsxExpression(parent) && parent.parent && (ts.isJsxElement(parent.parent) || ts.isJsxFragment(parent.parent))) return "child";
    if (ts.isPropertyAssignment(parent) && parent.initializer === child) {
      const name = ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name) ? parent.name.text : "";
      return isTextName(name, TEXT_PROPERTIES) ? "property" : "code";
    }
    if (ts.isVariableDeclaration(parent) && parent.initializer === child && (child === node || ts.isArrayLiteralExpression(child)) && STORED_CONSTANT.test(parent.name.getText())) return "ignored";
    if (ts.isNewExpression(parent) && parent.arguments?.[0] === child && ERROR_TYPES.has(calleeName(parent) ?? "")) return "property";
    if (ts.isReturnStatement(parent) || (ts.isArrowFunction(parent) && parent.body === child)) return "returned";
    if (ts.isBlock(parent) || ts.isSourceFile(parent)) return "code";
    if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) return "code";
    child = parent;
    parent = parent.parent;
  }
  return "code";
}

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map(span => "${}" + span.literal.text).join("");
  return null;
}

export function findHardcodedText(path: string, source: string): HardcodedText[] {
  const kind = path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  const found: HardcodedText[] = [];
  const report = (node: ts.Node, text: string) => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    found.push({ path, line: line + 1, text: text.trim().replace(/\s+/g, " ").slice(0, 80) });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      if (HAS_WORD.test(node.text)) report(node, node.text);
      return;
    }
    const text = literalText(node);
    if (text !== null && !KEY.test(text)) {
      const context = contextOf(node);
      const flagged =
        context === "attribute" || context === "child" || context === "property"
          ? HAS_WORD.test(text.replaceAll("${}", ""))
          : context === "returned"
            ? WORD.test(text) || isSentence(text)
            : context === "code" && isSentence(text);
      if (flagged) report(node, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
