import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { deflateRawSync, inflateRawSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
export const OUT_PATH = resolve(here, "..", "..", "src-tauri", "data", "places.bin");
export const MANIFEST_PATH = join(here, "sources.json");
export const SOURCE_URL = "https://download.geonames.org/export/dump/";
export const SOURCES = ["cities1000.zip", "admin1CodesASCII.txt", "admin2Codes.txt", "countryInfo.txt"];
export const MAGIC = "LPPLACE1";
export const MIN_POPULATION = 2000;
export const ADMIN_SEATS = new Set(["PPLA", "PPLA2"]);
export const LEFT_OUT = new Set(["PPLX"]);
const SCALE = 0x100000;

const USAGE = `Usage: node apps/desktop/scripts/places/build.mjs [--source <dir>] [--out <file>] [--update [--date <yyyy-mm-dd>]]

Builds the desktop app's offline place names (src-tauri/data/places.bin) from the GeoNames dump
(${SOURCE_URL}, CC BY 4.0): the towns of cities1000 with 2,000 people or more, plus the seats of
first- and second-order divisions (PPLA, PPLA2), without sections of a town (PPLX): the towns
ExifTool's Geolocation database answers with on the server. Files missing in --source are
downloaded there first (default: ${join(tmpdir(), "lp-geonames")}).

GeoNames only publishes its latest dump, so sources.json pins the one the bundled file was built
from: its date and the SHA-256 of each input and of the result. A build from other inputs stops,
unless --update records them (and --date, by default today) as the new pin.`;

export function quantize(lat, lon) {
  return {
    lat: Math.min(Math.trunc(((lat + 90) / 180) * SCALE + 0.5), 0xfffff),
    lon: Math.trunc(((lon + 180) / 360) * SCALE + 0.5) & 0xfffff,
  };
}

export function populationCode(population) {
  if (population < 100) return Math.max(0, Math.round(population)) * 10;
  const exponent = Math.floor(Math.log10(population)) - 1;
  const mantissa = Math.round(population / 10 ** exponent);
  return mantissa >= 100 ? 10 * 10 + exponent + 1 : mantissa * 10 + exponent;
}

export const populationOf = (code) => Math.floor(code / 10) * 10 ** (code % 10);

export const foldName = (text) => text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

export function readZipEntry(zip, name) {
  let eocd = zip.length - 22;
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  const entries = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < entries; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("broken zip directory");
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30);
    const comment = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const entryName = zip.toString("utf8", at + 46, at + 46 + nameLength);
    if (entryName === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`zip method ${method} is not supported`);
    }
    at += 46 + nameLength + extra + comment;
  }
  throw new Error(`${name} is not in the zip file`);
}

const rows = (text) =>
  text
    .split("\n")
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => line.replace(/\r$/, "").split("\t"));

export function keptTown(row) {
  const population = Number(row[14] || 0);
  const code = row[7];
  return !LEFT_OUT.has(code) && (population >= MIN_POPULATION || ADMIN_SEATS.has(code));
}

class Names {
  list = [""];
  index = new Map([["", 0]]);
  of(name) {
    const known = this.index.get(name);
    if (known !== undefined) return known;
    this.index.set(name, this.list.length);
    this.list.push(name);
    return this.list.length - 1;
  }
}

export function buildPlaces({ cities, admin1, admin2, countries }) {
  const countryNames = new Map(rows(countries).map((r) => [r[0], r[4]]));
  const admin1Names = new Map(rows(admin1).map((r) => [r[0], r[1]]));
  const admin2Names = new Map(rows(admin2).map((r) => [r[0], r[1]]));
  const towns = rows(cities)
    .filter(keptTown)
    .map((r) => {
      const q = quantize(Number(r[4]), Number(r[5]));
      return {
        id: Number(r[0]),
        name: r[1],
        lat: q.lat,
        lon: q.lon,
        country: r[8],
        region: admin1Names.get(`${r[8]}.${r[10]}`) ?? "",
        subregion: admin2Names.get(`${r[8]}.${r[10]}.${r[11]}`) ?? "",
        population: populationCode(Number(r[14] || 0)),
      };
    })
    .sort((a, b) => a.lat - b.lat || a.lon - b.lon || a.id - b.id);
  const countryList = new Names();
  const regionList = new Names();
  const subregionList = new Names();
  const countryIndex = towns.map((t) => countryList.of(`${t.country}${countryNames.get(t.country) ?? t.country}`));
  const regionIndex = towns.map((t) => regionList.of(t.region));
  const subregionIndex = towns.map((t) => subregionList.of(t.subregion));
  return { towns, countryIndex, regionIndex, subregionIndex, countries: countryList.list, regions: regionList.list, subregions: subregionList.list };
}

function text(lines) {
  const body = Buffer.from(lines.join("\n"), "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32LE(body.length);
  return [length, body];
}

function column(count, width, value) {
  const out = Buffer.alloc(count * width);
  for (let i = 0; i < count; i++) {
    if (width === 1) out.writeUInt8(value(i), i);
    else if (width === 2) out.writeUInt16LE(value(i), i * 2);
    else out.writeUInt32LE(value(i), i * 4);
  }
  return out;
}

export function encodePlaces(built, date) {
  const { towns } = built;
  const n = towns.length;
  if (built.countries.length > 0x100 || built.regions.length > 0x10000 || built.subregions.length > 0x10000) {
    throw new Error("too many countries, regions or subregions for the format");
  }
  const head = Buffer.alloc(8 + 4 * 4);
  head.write(MAGIC, 0, "latin1");
  head.writeUInt32LE(n, 8);
  head.writeUInt32LE(built.countries.length, 12);
  head.writeUInt32LE(built.regions.length, 16);
  head.writeUInt32LE(built.subregions.length, 20);
  const names = towns.map((t) => {
    const key = foldName(t.name);
    return key === t.name.toLowerCase() ? t.name : `${t.name}\u001f${key}`;
  });
  const raw = Buffer.concat([
    head,
    ...text([date]),
    ...text(built.countries),
    ...text(built.regions),
    ...text(built.subregions),
    ...text(names),
    column(n, 4, (i) => towns[i].lat - (i > 0 ? towns[i - 1].lat : 0)),
    column(n, 4, (i) => towns[i].lon),
    column(n, 1, (i) => built.countryIndex[i]),
    column(n, 2, (i) => built.regionIndex[i]),
    column(n, 2, (i) => built.subregionIndex[i]),
    column(n, 2, (i) => towns[i].population),
  ]);
  return deflateRawSync(raw, { level: 9, memLevel: 9 });
}

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

export function sourceProblems(pinned, actual) {
  return SOURCES.flatMap((file) =>
    pinned[file] === actual[file] ? [] : [`${file}: pinned ${pinned[file] ?? "nothing"}, found ${actual[file] ?? "nothing"}`],
  );
}

export const rawSha256 = (encoded) => sha256(inflateRawSync(encoded));

async function fetchMissing(source) {
  mkdirSync(source, { recursive: true });
  for (const file of SOURCES) {
    const path = join(source, file);
    if (existsSync(path)) continue;
    const response = await fetch(SOURCE_URL + file);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      source: { type: "string", default: join(tmpdir(), "lp-geonames") },
      out: { type: "string", default: OUT_PATH },
      update: { type: "boolean" },
      date: { type: "string", default: new Date().toISOString().slice(0, 10) },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  await fetchMissing(values.source);
  const read = (file) => readFileSync(join(values.source, file));
  const sources = Object.fromEntries(SOURCES.map((file) => [file, sha256(read(file))]));
  const problems = sourceProblems(manifest.sources, sources);
  if (problems.length > 0 && !values.update) {
    throw new Error(`the GeoNames files differ from the pinned ones (run with --update to pin them):\n${problems.join("\n")}`);
  }
  const date = values.update ? values.date : manifest.date;
  const built = buildPlaces({
    cities: readZipEntry(read("cities1000.zip"), "cities1000.txt").toString("utf8"),
    admin1: read("admin1CodesASCII.txt").toString("utf8"),
    admin2: read("admin2Codes.txt").toString("utf8"),
    countries: read("countryInfo.txt").toString("utf8"),
  });
  const encoded = encodePlaces(built, `GeoNames ${date}`);
  const output = { file: "src-tauri/data/places.bin", bytes: encoded.length, sha256: sha256(encoded), rawSha256: rawSha256(encoded) };
  if (!values.update && output.rawSha256 !== manifest.output.rawSha256) {
    throw new Error(`the pinned sources built different place names (raw sha256 ${output.rawSha256}, pinned ${manifest.output.rawSha256})`);
  }
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, encoded);
  if (values.update) writeFileSync(MANIFEST_PATH, `${JSON.stringify({ ...manifest, date, sources, output }, null, 2)}\n`);
  console.log(`GeoNames ${date}: ${built.towns.length} towns, ${built.countries.length - 1} countries, ${encoded.length} bytes`);
  console.log(`sha256 ${output.sha256} (inflated ${output.rawSha256})`);
  for (const [file, sum] of Object.entries(sources)) console.log(`  ${file} ${sum}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
