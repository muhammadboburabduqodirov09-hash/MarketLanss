import test from "node:test";
import assert from "node:assert/strict";
import { formatUzbekDate, translate } from "../src/lib/translations.js";

test("formatUzbekDate spells out the month the way full-ICU Uzbek does", () => {
  assert.equal(formatUzbekDate(new Date(2026, 10, 16)), "16-noy, 2026");
  assert.equal(formatUzbekDate(new Date(2026, 0, 3)), "3-yan, 2026");
});

test("formatUzbekDate can lead with the weekday", () => {
  assert.equal(formatUzbekDate(new Date(2026, 10, 16), { weekday: true }), "dushanba, 16-noy, 2026");
  assert.equal(formatUzbekDate(new Date(2026, 10, 15), { weekday: true }), "yakshanba, 15-noy, 2026");
});

test("import, freshness, and seller-report messages are translated in all supported languages", () => {
  for (const language of ["en", "ru", "uz"]) {
    for (const key of ["exportSellerReport", "mappingProfileApplied", "freshnessTitle", "historyCoverageHelp", "reportMetrics.netProfit"]) {
      assert.notEqual(translate(language, key), key, `${language} is missing ${key}`);
    }
  }
});
