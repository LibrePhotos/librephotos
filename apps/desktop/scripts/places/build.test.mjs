import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateRawSync, inflateRawSync } from "node:zlib";

import {
  MAGIC,
  MANIFEST_PATH,
  OUT_PATH,
  SOURCES as SOURCE_FILES,
  buildPlaces,
  encodePlaces,
  foldName,
  keptTown,
  populationCode,
  populationOf,
  quantize,
  rawSha256,
  readZipEntry,
  sha256,
  sourceProblems,
} from "./build.mjs";

function city(id, name, lat, lon, code, country, admin1, admin2, population) {
  return [id, name, name, "", lat, lon, "P", code, country, "", admin1, admin2, "", "", population, "", "", "Europe/Zurich", "2024-01-01"].join("\t");
}

const CITIES = [
  city(2657928, "Zermatt", 46.02126, 7.74912, "PPL", "CH", "VS", "2306", 5800),
  city(2658761, "Täsch", 46.06939, 7.77831, "PPL", "CH", "VS", "2306", 1200),
  city(2658205, "Sion", 46.22739, 7.35559, "PPLA", "CH", "VS", "2302", 600),
  city(2950159, "Berlin", 52.52437, 13.41053, "PPLC", "DE", "16", "00", 3426354),
  city(6545310, "Mitte", 52.52003, 13.40489, "PPLX", "DE", "16", "00", 98500),
  city(2267057, "Lisbon", 38.71667, -9.13333, "PPLC", "PT", "14", "1106", 517802),
].join("\n");

const SOURCES = {
  cities: CITIES,
  admin1: "CH.VS\tValais\tValais\t2658205\nDE.16\tState of Berlin\tState of Berlin\t2950157\nPT.14\tLisbon\tLisbon\t2267056\n",
  admin2: "CH.VS.2306\tVisp District\tVisp District\t2658102\nCH.VS.2302\tSion District\tSion District\t2658205\nPT.14.1106\tLisbon\tLisbon\t8012528\n",
  countries: "#ISO\tISO3\tISO-Numeric\tfips\tCountry\n" + "CH\tCHE\t756\tSZ\tSwitzerland\nDE\tDEU\t276\tGM\tGermany\nPT\tPRT\t620\tPO\tPortugal\n",
};

function readText(raw, at) {
  const length = raw.readUInt32LE(at);
  return { lines: raw.toString("utf8", at + 4, at + 4 + length).split("\n"), next: at + 4 + length };
}

function decode(encoded) {
  const raw = inflateRawSync(encoded);
  assert.equal(raw.toString("latin1", 0, 8), MAGIC);
  const n = raw.readUInt32LE(8);
  let at = 24;
  const texts = [];
  for (let i = 0; i < 5; i++) {
    const { lines, next } = readText(raw, at);
    texts.push(lines);
    at = next;
  }
  const [date, countries, regions, subregions, names] = texts;
  const lats = [];
  let lat = 0;
  for (let i = 0; i < n; i++) lats.push((lat += raw.readUInt32LE(at + i * 4)));
  at += n * 4;
  const lons = Array.from({ length: n }, (_, i) => raw.readUInt32LE(at + i * 4));
  at += n * 4;
  const country = Array.from({ length: n }, (_, i) => raw.readUInt8(at + i));
  at += n;
  const region = Array.from({ length: n }, (_, i) => raw.readUInt16LE(at + i * 2));
  at += n * 2;
  const subregion = Array.from({ length: n }, (_, i) => raw.readUInt16LE(at + i * 2));
  at += n * 2;
  const population = Array.from({ length: n }, (_, i) => raw.readUInt16LE(at + i * 2));
  at += n * 2;
  assert.equal(at, raw.length);
  return {
    date: date[0],
    towns: names.map((entry, i) => ({
      name: entry.split("\u001f")[0],
      key: entry.split("\u001f")[1] ?? null,
      lat: lats[i],
      lon: lons[i],
      country: countries[country[i]],
      region: regions[region[i]],
      subregion: subregions[subregion[i]],
      population: populationOf(population[i]),
    })),
  };
}

test("keeps the towns ExifTool's Geolocation database keeps, without sections of a town", () => {
  const row = (code, population) => city(1, "x", 0, 0, code, "CH", "", "", population).split("\t");
  assert.equal(keptTown(row("PPL", 2000)), true);
  assert.equal(keptTown(row("PPL", 1999)), false);
  assert.equal(keptTown(row("PPLA2", 10)), true);
  assert.equal(keptTown(row("PPLA", 0)), true);
  assert.equal(keptTown(row("PPLA3", 500)), false);
  assert.equal(keptTown(row("PPLX", 90000)), false);
});

test("quantizes positions to 20 bits like ExifTool, and keeps populations to two digits", () => {
  assert.deepEqual(quantize(-90, -180), { lat: 0, lon: 0 });
  assert.deepEqual(quantize(0, 0), { lat: 0x80000, lon: 0x80000 });
  assert.deepEqual(quantize(90, 180), { lat: 0xfffff, lon: 0 });
  assert.deepEqual(quantize(89.9999999, 0), { lat: 0xfffff, lon: 0x80000 });
  for (const population of [0, 7, 99, 100, 2000, 5849, 99_999, 3_426_354, 24_874_500]) {
    const back = populationOf(populationCode(population));
    assert.ok(Math.abs(back - population) <= population * 0.05 + 1, `${population} came back as ${back}`);
    assert.ok(populationCode(population) < 0x10000);
  }
  assert.equal(foldName("Zürich"), "zurich");
  assert.equal(foldName("Kraków"), "krakow");
});

test("writes the towns sorted by position with their region, subregion and country names", () => {
  const decoded = decode(encodePlaces(buildPlaces(SOURCES), "GeoNames 2026-12-12"));
  assert.equal(decoded.date, "GeoNames 2026-12-12");
  assert.deepEqual(
    decoded.towns.map((t) => [t.name, t.subregion, t.region, t.country]),
    [
      ["Lisbon", "Lisbon", "Lisbon", "PTPortugal"],
      ["Zermatt", "Visp District", "Valais", "CHSwitzerland"],
      ["Sion", "Sion District", "Valais", "CHSwitzerland"],
      ["Berlin", "", "State of Berlin", "DEGermany"],
    ],
  );
  assert.deepEqual(decoded.towns.map((t) => t.lat), [...decoded.towns.map((t) => t.lat)].sort((a, b) => a - b));
  assert.equal(decoded.towns[1].lat, quantize(46.02126, 7.74912).lat);
  assert.equal(decoded.towns[3].population, 3_400_000);
});

test("stores a folded search key only for names that need one", () => {
  const sources = { ...SOURCES, cities: city(1, "Zürich", 47.36667, 8.55, "PPLA", "CH", "ZH", "", 341730) };
  const [town] = decode(encodePlaces(buildPlaces(sources), "GeoNames 2026-12-12")).towns;
  assert.deepEqual([town.name, town.key], ["Zürich", "zurich"]);
});

function zipOf(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data, method } of entries) {
    const body = method === 8 ? deflateRawSync(data) : data;
    const nameBytes = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(method, 10);
    dir.writeUInt32LE(body.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28);
    dir.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    central.push(dir, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test("reads stored and deflated entries of the GeoNames zip", () => {
  const zip = zipOf([
    { name: "readme.txt", data: Buffer.from("hello"), method: 0 },
    { name: "cities1000.txt", data: Buffer.from(CITIES), method: 8 },
  ]);
  assert.equal(readZipEntry(zip, "readme.txt").toString(), "hello");
  assert.equal(readZipEntry(zip, "cities1000.txt").toString(), CITIES);
  assert.throws(() => readZipEntry(zip, "missing.txt"), /not in the zip/);
  assert.throws(() => readZipEntry(Buffer.alloc(30), "x"), /not a zip/);
});

test("the bundled place file is one this script writes", { skip: !existsSync(OUT_PATH) }, () => {
  const decoded = decode(readFileSync(OUT_PATH));
  assert.match(decoded.date, /^GeoNames \d{4}-\d{2}-\d{2}$/);
  assert.ok(decoded.towns.length > 100_000);
  const zermatt = decoded.towns.find((t) => t.name === "Zermatt");
  assert.deepEqual([zermatt?.subregion, zermatt?.region, zermatt?.country], ["Visp District", "Valais", "CHSwitzerland"]);
});

test("the bundled place file is the one its pinned GeoNames files build", { skip: !existsSync(OUT_PATH) }, () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const bundled = readFileSync(OUT_PATH);
  assert.deepEqual(Object.keys(manifest.sources).sort(), [...SOURCE_FILES].sort());
  for (const sum of Object.values(manifest.sources)) assert.match(sum, /^[0-9a-f]{64}$/);
  assert.equal(bundled.length, manifest.output.bytes);
  assert.equal(sha256(bundled), manifest.output.sha256);
  assert.equal(rawSha256(bundled), manifest.output.rawSha256);
  assert.equal(decode(bundled).date, `GeoNames ${manifest.date}`);
});

test("names each GeoNames file that is not the pinned one", () => {
  const pinned = Object.fromEntries(SOURCE_FILES.map((file) => [file, "a".repeat(64)]));
  assert.deepEqual(sourceProblems(pinned, { ...pinned }), []);
  const problems = sourceProblems(pinned, { ...pinned, "admin2Codes.txt": "b".repeat(64), "countryInfo.txt": undefined });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^admin2Codes.txt: pinned a+, found b+$/);
  assert.match(problems[1], /^countryInfo.txt: .* found nothing$/);
});
