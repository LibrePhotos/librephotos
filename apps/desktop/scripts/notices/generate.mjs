import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const desktopRoot = resolve(here, "..", "..");
const tauriRoot = join(desktopRoot, "src-tauri");
export const NOTICES_PATH = join(desktopRoot, "public", "THIRD-PARTY-NOTICES.txt");

export const WINDOWS_TARGET = "x86_64-pc-windows-msvc";
export const MACOS_TARGETS = ["aarch64-apple-darwin", "x86_64-apple-darwin"];
export const LINUX_TARGET = "x86_64-unknown-linux-gnu";

const COMMON_HEADER = [
  "LibrePhotos Viewer: third-party notices",
  "",
  "LibrePhotos Viewer is free software under the MIT license: https://github.com/LibrePhotos/librephotos",
  "It contains the open-source components listed below, each under its own license.",
  "",
  "This product includes DNG technology under license by Adobe.",
  "This software is based in part on the work of the Independent JPEG Group.",
  "",
  "Place names come from GeoNames (https://www.geonames.org), licensed under the Creative Commons",
  "Attribution 4.0 License (https://creativecommons.org/licenses/by/4.0/). The app stores them in a",
  "smaller form: towns with at least 2,000 people or an administrative seat, with region and country.",
  "",
  "Components under the Mozilla Public License 2.0 are used unmodified. Their source code is",
  "available at the repository or crates.io address given with each of them.",
  "",
  "Smart search, once turned on, downloads the OpenCLIP ViT-B/32 model (MIT License,",
  "https://github.com/mlfoundations/open_clip) and keeps its license file next to it.",
  "Text in pictures, once turned on, downloads the PP-OCRv6 small models from PaddlePaddle (Apache",
  "License 2.0, https://github.com/PaddlePaddle/PaddleOCR). The app contains the list of characters",
  "these models read, from the same project and under the same license (Copyright (c) PaddlePaddle",
  "Authors); the Apache License 2.0 is printed with the components below.",
];

const PLATFORM_CODECS = [
  {
    matches: (target) => target.includes("-windows-"),
    lines: [
      "On Windows, pictures in the formats HEIC, HEIF and AVIF, and videos, are decoded by components of",
      "Windows (Windows Imaging Component, Media Foundation, Microsoft Edge WebView2), not by this app.",
      "Smart search and text in pictures download ONNX Runtime from Microsoft's releases (MIT License)",
      "with its license and third-party notices.",
    ],
  },
  {
    matches: (target) => target.endsWith("-apple-darwin"),
    lines: [
      "On macOS, pictures in the formats HEIC, HEIF and AVIF are decoded by ImageIO, and videos are played",
      "by WebKit, both components of macOS, not by this app.",
    ],
  },
  {
    matches: (target) => target === "aarch64-apple-darwin",
    lines: [
      "On a Mac with Apple silicon the app contains ONNX Runtime (https://github.com/microsoft/onnxruntime),",
      "Copyright (c) Microsoft Corporation, under the MIT License. Its third-party notices are at",
      "https://github.com/microsoft/onnxruntime/blob/v1.31.0/ThirdPartyNotices.txt.",
    ],
  },
  {
    matches: (target) => target.endsWith("-linux-gnu"),
    lines: [
      "On Linux, the app itself contains no decoder for HEIC, HEIF and AVIF: it loads the library libheif",
      "(https://github.com/strukturag/libheif, GNU Lesser General Public License 3.0 or later) when a",
      "picture needs it. The deb and rpm packages use the libheif of the system, the WebKitGTK of the system",
      "for the window, and its GStreamer for videos.",
      "Videos the system cannot play are converted by the program ffmpeg if it is installed; the app neither",
      "contains nor downloads it.",
      "The AppImage brings copies of libheif and libde265 (https://github.com/strukturag/libde265,",
      "GNU Lesser General Public License 3.0 or later) and dav1d (https://code.videolan.org/videolan/dav1d,",
      "BSD 2-Clause License) in usr/lib, and of WebKitGTK, GTK, GStreamer and the libraries they need, taken from",
      "Ubuntu 22.04. Their licenses are in usr/share/doc inside the AppImage, which also says where the sources are.",
      "Start the AppImage with --appimage-extract to unpack it and replace any of these libraries.",
      "Smart search and text in pictures download ONNX Runtime from Microsoft's releases (MIT License)",
      "with its license and third-party notices.",
    ],
  },
];

export function header(targets) {
  const lines = [...COMMON_HEADER];
  for (const codecs of PLATFORM_CODECS) {
    if (targets.some(codecs.matches)) lines.push("", ...codecs.lines);
  }
  return lines;
}

export const HEADER = header([WINDOWS_TARGET]);

export const INTERFACE_FONT = {
  kind: "font",
  name: "Inter",
  version: "4.1",
  license: "OFL-1.1",
  source: "https://github.com/rsms/inter/releases/tag/v4.1",
  dir: resolve(desktopRoot, "..", "..", "packages", "photo-editor", "src", "font"),
};

const KIND_LABELS = { crate: "Rust crate", font: "font", npm: "npm package" };

const LICENSE_FILE = /^(licen[cs]e|copying|notice|copyright|unlicense|authors)([-._].*)?$/i;

export function licenseFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => LICENSE_FILE.test(name) && statSync(join(dir, name)).isFile())
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, text: readFileSync(join(dir, name), "utf8").replace(/\r\n/g, "\n").trim() }));
}

export function shippedCrates(metadata) {
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
  const root = metadata.resolve.root;
  const seen = new Set();
  const queue = [root];
  while (queue.length) {
    const id = queue.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) {
      if (dep.dep_kinds.some((kind) => kind.kind === null)) queue.push(dep.pkg);
    }
  }
  seen.delete(root);
  return [...seen]
    .map((id) => packages.get(id))
    .filter(Boolean)
    .map((pkg) => ({
      kind: "crate",
      name: pkg.name,
      version: pkg.version,
      license: pkg.license ?? pkg.license_file ?? "see the license files",
      source: pkg.repository ?? `https://crates.io/crates/${pkg.name}/${pkg.version}`,
      dir: dirname(pkg.manifest_path),
    }));
}

export function shippedNpmPackages(lock, nodeModulesRoot) {
  return Object.entries(lock.packages ?? {})
    .filter(([key, entry]) => key.startsWith("node_modules/") && !entry.dev && !entry.devOptional && !entry.link)
    .map(([key, entry]) => {
      const name = key.slice(key.lastIndexOf("node_modules/") + "node_modules/".length);
      const dir = resolve(nodeModulesRoot, "..", key);
      const manifest = existsSync(join(dir, "package.json")) ? JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) : {};
      const repository = typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
      return {
        kind: "npm",
        name,
        version: entry.version,
        license: entry.license ?? manifest.license ?? "see the license files",
        source: repository ?? `https://www.npmjs.com/package/${name}/v/${entry.version}`,
        dir,
      };
    });
}

export function render(components, targets = [WINDOWS_TARGET]) {
  const unique = new Map();
  for (const component of components) {
    unique.set(`${component.kind}:${component.name}@${component.version}`, component);
  }
  const sorted = [...unique.values()].sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name) || a.version.localeCompare(b.version, "en", { numeric: true }),
  );
  const texts = new Map();
  const entries = sorted.map((component) => {
    const refs = licenseFiles(component.dir).map((file) => {
      if (!texts.has(file.text)) texts.set(file.text, { id: `T${texts.size + 1}`, users: [] });
      const text = texts.get(file.text);
      text.users.push(`${component.name} ${component.version}`);
      return `${file.name}: ${text.id}`;
    });
    return { component, refs };
  });
  const rule = "=".repeat(78);
  const lines = [...header(targets), "", `Components (${sorted.length})`, rule, ""];
  for (const { component, refs } of entries) {
    lines.push(`${component.name} ${component.version} (${KIND_LABELS[component.kind]}), ${component.license}`, `  ${component.source}`);
    lines.push(refs.length ? `  License text: ${refs.join(", ")}` : "  The package ships no license file; see its license above.");
    lines.push("");
  }
  lines.push(`License texts (${texts.size})`, rule, "");
  for (const [text, { id, users }] of texts) {
    lines.push(`[${id}] used by ${users.join(", ")}`, "-".repeat(78), text, "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function cargoMetadata(target) {
  return JSON.parse(
    execFileSync(
      "cargo",
      ["metadata", "--format-version", "1", "--locked", "--filter-platform", target, "--manifest-path", join(tauriRoot, "Cargo.toml")],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  );
}

export function generate({ targets }) {
  const crates = targets.flatMap((target) => shippedCrates(cargoMetadata(target)));
  const lock = JSON.parse(readFileSync(join(desktopRoot, "package-lock.json"), "utf8"));
  const nodeModules = join(desktopRoot, "node_modules");
  if (!existsSync(nodeModules)) {
    throw new Error("apps/desktop/node_modules is missing: run npm ci in apps/desktop first");
  }
  return render([...crates, INTERFACE_FONT, ...shippedNpmPackages(lock, nodeModules)], targets);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({
    options: {
      target: { type: "string", multiple: true, default: [WINDOWS_TARGET] },
      out: { type: "string", default: NOTICES_PATH },
    },
  });
  const text = generate({ targets: values.target });
  writeFileSync(values.out, text);
  console.log(`wrote ${values.out} (${text.length} bytes)`);
}
