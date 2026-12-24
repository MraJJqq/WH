import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { migrateLegacyViewportState, VIEWPORT_STORAGE_KEY } from "../kline/v14-viewport-state.js";

test("WH removes a per-series V6 viewport key only after WH persistence succeeds", async () => {
  const source = await readFile(new URL("../kline/v14-kline-view.js", import.meta.url), "utf8");
  const start = source.indexOf("function migrateLegacyViewportKey(key){");
  const end = source.indexOf("\nfunction ask()", start);
  assert.ok(start >= 0 && end > start, "legacy migration function exists");
  const migration = source.slice(start, end);
  const write = migration.indexOf('localStorage.setItem(VIEWPORT_STORAGE_KEY,JSON.stringify(legacy))');
  const remove = migration.indexOf('localStorage.removeItem("vegas-wh-forex-viewport-legacy:"+key)');
  assert.ok(write >= 0, "WH state is persisted");
  const activate = migration.indexOf("viewportState=legacy");
  const initialized = migration.indexOf("viewportKeyInitialized=true");
  const cleanupTry = migration.indexOf("try{localStorage.removeItem");
  assert.ok(remove > write, "legacy key cleanup follows successful WH persistence");
  assert.ok(activate > write && initialized > activate, "WH migration state activates immediately after persistence");
  assert.ok(cleanupTry > initialized, "legacy cleanup is isolated after WH state activation");
  assert.match(migration.slice(cleanupTry), /try\{localStorage\.removeItem\([^)]*\)\}catch\(_\)\{\}/, "legacy cleanup failure is swallowed without aborting migration state");
});

test("WH global migration keeps the migrated state when legacy-key cleanup fails", () => {
  const legacy = { version: 2, barW: 9, anchorTime: 1700000000, anchorOffset: 0, anchorAtLatest: true };
  const values = new Map([["vegas-wh-forex-kline-viewport-legacy-v1", JSON.stringify(legacy)]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: () => { throw new Error("storage cleanup denied"); }
  };
  const migrated = migrateLegacyViewportState(storage);
  assert.equal(migrated.anchorTime, legacy.anchorTime);
  assert.equal(JSON.parse(values.get(VIEWPORT_STORAGE_KEY)).anchorTime, legacy.anchorTime);
});

test("WH global migration also keeps an existing WH state when cleanup fails", () => {
  const current = { version: 2, barW: 10, anchorTime: 1700003600, anchorOffset: 0, anchorAtLatest: true };
  const values = new Map([[VIEWPORT_STORAGE_KEY, JSON.stringify(current)]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: () => { throw new Error("storage cleanup denied"); }
  };
  const migrated = migrateLegacyViewportState(storage);
  assert.equal(migrated.anchorTime, current.anchorTime);
});

test("WH global legacy viewport migration only persists normalized legacy data", async () => {
  const source = await readFile(new URL("../kline/v14-viewport-state.js", import.meta.url), "utf8");
  assert.match(source, /const LEGACY_STORAGE_KEY="vegas-wh-forex-kline-viewport-legacy-v1"/);
  assert.match(source, /function removeLegacyViewportKey\(storage\)\{try\{storage\?\.removeItem\(LEGACY_STORAGE_KEY\)\}catch\(_\)\{\}\}/);
  assert.match(source, /storage\?\.setItem\(VIEWPORT_STORAGE_KEY,JSON\.stringify\(legacy\)\)/);
});
