import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, CATEGORY_NAMES } from "./categories.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("category names are unique", () => {
  assert.equal(new Set(CATEGORY_NAMES).size, CATEGORY_NAMES.length);
});

test("schema enum matches the category list and order", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schema", "widget.schema.json"), "utf8"));
  assert.deepEqual(schema.properties.category.enum, CATEGORY_NAMES);
});

test("every category has a description", () => {
  for (const category of CATEGORIES) {
    assert.equal(typeof category.description, "string");
    assert.ok(category.description.trim().length > 0, category.name);
  }
});
