export const INTERFACE_FONT_CSS = "packages/photo-editor/src/font/interfaceFont.css";

const SOURCES = /^(apps|packages)\/.+\.(css|scss|html|[cm]?[jt]sx?|py|rs)$/;
const OWN_STACKS = [INTERFACE_FONT_CSS, "apps/backend/librephotos/startup_page.py"];
const OTHER_APPS = /^apps\/mobile\//;
const TESTS = /(^|\/)(tests?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/;
const SYSTEM_FONT = /-apple-system|BlinkMacSystemFont|\bHelvetica\b|\bArial\b|Segoe UI(?! (Emoji|Symbol))/;

const isChecked = (path) => SOURCES.test(path) && !OWN_STACKS.includes(path) && !OTHER_APPS.test(path) && !TESTS.test(path);

export function fontViolations(files) {
  return files
    .filter((file) => file.status !== "deleted" && isChecked(file.path))
    .flatMap((file) => {
      const lines = file.text.split("\n");
      return [...file.added]
        .filter((line) => SYSTEM_FONT.test(lines[line - 1] ?? ""))
        .map((line) => ({ path: file.path, line, text: lines[line - 1].trim() }));
    });
}
