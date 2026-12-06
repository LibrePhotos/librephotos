const fs = require("node:fs");
const path = require("node:path");

const MARKDOWN_LINK = /^([^?#]+\.mdx?)([?#].*)?$/;

function toPosix(file) {
  return file.split(path.sep).join("/");
}

function contentRelative(file, roots) {
  for (const root of roots) {
    const relative = path.relative(root, file);
    if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
      return toPosix(path.dirname(relative));
    }
  }
  return null;
}

function localizedDocLink(url, fromDir, { siteDir, docsDir, localizedDir }) {
  const match = MARKDOWN_LINK.exec(url);
  if (!match || url.startsWith("/") || url.startsWith("@site/") || /^[a-z][a-z\d+.-]*:/i.test(url)) {
    return null;
  }
  const [, pathname, suffix = ""] = match;
  const bare = !pathname.startsWith("./") && !pathname.startsWith("../");
  const candidates = [path.posix.join(fromDir, decodeURIComponent(pathname))];
  if (bare) {
    candidates.push(path.posix.normalize(decodeURIComponent(pathname)));
  }
  for (const target of candidates) {
    for (const root of [localizedDir, docsDir]) {
      if (fs.existsSync(path.join(siteDir, root, target))) {
        return `@site/${root}/${target}${suffix}`;
      }
    }
  }
  return null;
}

function localizedDocLinks(options) {
  const roots = [options.localizedDir, options.docsDir].map((root) => path.join(options.siteDir, root));
  const rewrite = (node, fromDir) => {
    if ((node.type === "link" || node.type === "definition") && typeof node.url === "string") {
      node.url = localizedDocLink(node.url, fromDir, options) ?? node.url;
    }
    for (const child of node.children ?? []) {
      rewrite(child, fromDir);
    }
  };
  return (root, file) => {
    const fromDir = contentRelative(file.path, roots);
    if (fromDir !== null) {
      rewrite(root, fromDir);
    }
  };
}

module.exports = { localizedDocLink, localizedDocLinks };
