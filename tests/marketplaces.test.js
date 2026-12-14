import test from "node:test";
import assert from "node:assert/strict";
import { POPULAR_MARKETPLACES, normalizeMarketplaceName } from "../src/lib/marketplaces.js";

test("marketplace picker has 15 curated options and includes four regional platforms", () => {
  assert.equal(POPULAR_MARKETPLACES.length, 15);
  for (const name of ["Uzum Market", "Asaxiy", "Olcha", "ZoodMall"]) {
    assert.ok(POPULAR_MARKETPLACES.includes(name));
  }
});

test("custom marketplace names are trimmed and whitespace-normalized", () => {
  assert.equal(normalizeMarketplaceName("  My   Local Market  "), "My Local Market");
  assert.equal(normalizeMarketplaceName("  "), "");
});
