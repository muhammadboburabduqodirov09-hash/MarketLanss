import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  applyImportMappingProfile,
  createImportMappingProfile,
  findOverlappingImports,
  fingerprintRows,
  getImportDateRange,
  getReportFreshness,
  readImportMappingProfile,
  saveImportMappingProfile,
} from "../src/lib/imports.js";

test("saved mapping profiles apply only to the same report type and header set", () => {
  const headers = ["Order Number", "Total", "Sale date"];
  const profile = createImportMappingProfile("orders", headers, {
    "Order Number": "orderId",
    Total: "amount",
    "Sale date": "date",
  });
  const detected = { "Order Number": "orderId", Total: "", "Sale date": "date" };

  const applied = applyImportMappingProfile(
    profile,
    "orders",
    ["Sale date", "Order Number", "Total"],
    detected,
    ["orderId", "amount", "date"],
  );
  assert.equal(applied.applied, true);
  assert.deepEqual(applied.mappings, { "Sale date": "date", "Order Number": "orderId", Total: "amount" });

  assert.equal(applyImportMappingProfile(profile, "payments", headers, detected, ["orderId", "amount", "date"]).applied, false);
  assert.equal(applyImportMappingProfile(profile, "orders", [...headers, "SKU"], detected, ["orderId", "amount", "date", "sku"]).applied, false);
});

test("mapping profiles can be stored and replaced per report type and header set", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
  const headers = ["Order ID", "Total"];
  saveImportMappingProfile(createImportMappingProfile("orders", headers, { "Order ID": "orderId", Total: "amount" }), storage);
  saveImportMappingProfile(createImportMappingProfile("orders", headers, { "Order ID": "orderId", Total: "" }), storage);
  assert.equal(readImportMappingProfile("orders", headers, storage).mappings.total, "");
  assert.equal(readImportMappingProfile("payments", headers, storage), null);
});

test("date coverage and overlap detection keep disjoint order periods active", () => {
  const january = {
    id: "jan", fileName: "orders.csv", reportType: "orders",
    rows: [{ date: "2026-01-02" }, { date: "2026-01-31" }],
  };
  const february = {
    id: "feb", fileName: "orders.csv", reportType: "orders",
    rows: [{ date: "2026-02-01" }, { date: "2026-02-28" }],
  };
  const update = {
    id: "update", fileName: "orders-update.csv", reportType: "orders",
    rows: [{ date: "2026-01-15" }, { date: "2026-02-10" }],
  };
  assert.deepEqual(getImportDateRange(january), { start: "2026-01-02", end: "2026-01-31" });
  assert.deepEqual(findOverlappingImports([january, february], update).map((item) => item.id), ["jan", "feb"]);
  assert.deepEqual(findOverlappingImports([january], february), []);
});

test("inventory snapshots overlap and report freshness only compares active dated data", () => {
  const imports = [
    { id: "orders", fileName: "orders.csv", reportType: "orders", rows: [{ date: "2026-03-10" }] },
    { id: "payments", fileName: "payments.csv", reportType: "payments", rows: [{ date: "2026-03-04" }] },
    { id: "old-payments", fileName: "old.csv", reportType: "payments", isActive: false, rows: [{ date: "2026-03-15" }] },
    { id: "stock", fileName: "stock.csv", reportType: "products", rows: [{ sku: "A", stockQuantity: 3 }] },
  ];
  assert.deepEqual(findOverlappingImports(imports, {
    reportType: "products",
    rows: [{ sku: "A", stockQuantity: 2 }],
  }).map((item) => item.id), ["stock"]);
  assert.deepEqual(findOverlappingImports(imports, {
    reportType: "products",
    rows: [{ sku: "A", description: "Catalog-only update" }],
  }), []);
  assert.deepEqual(getReportFreshness(imports), {
    latestDate: "2026-03-10",
    behind: [{
      reportType: "payments",
      latestDate: "2026-03-04",
      fileName: "payments.csv",
      importedAt: undefined,
    }],
  });
});

test("row fingerprints are stable across header order and detect changed data", async () => {
  const first = await fingerprintRows([{ order_id: "A", amount: "12" }], webcrypto);
  const same = await fingerprintRows([{ amount: "12", order_id: "A" }], webcrypto);
  const changed = await fingerprintRows([{ amount: "13", order_id: "A" }], webcrypto);
  assert.equal(first, same);
  assert.notEqual(first, changed);
  assert.equal(await fingerprintRows([], null), null);
});
