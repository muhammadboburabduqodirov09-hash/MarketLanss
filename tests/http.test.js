import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBody } from "../src/lib/http.js";

const request = (headers, body = "{}") => new Request("https://shop.example/api", { method: "POST", headers, body });

test("readJsonBody accepts same-origin JSON and requests without an Origin header", async () => {
  const headers = { "Content-Type": "application/json" };
  assert.deepEqual((await readJsonBody(request(headers, '{"ok":true}'), 100)).data, { ok: true });
  assert.deepEqual((await readJsonBody(request({ ...headers, Origin: "https://shop.example" }), 100)).data, {});
});

test("readJsonBody rejects cross-origin, wrong content type, oversize and malformed requests", async () => {
  const headers = { "Content-Type": "application/json" };
  assert.equal((await readJsonBody(request({ ...headers, Origin: "https://other.example" }), 100)).status, 403);
  assert.equal((await readJsonBody(request({ ...headers, Origin: "null" }), 100)).status, 403);
  assert.equal((await readJsonBody(request({ "Content-Type": "text/plain" }), 100)).status, 415);
  assert.equal((await readJsonBody(request(headers, "x".repeat(101)), 100)).status, 413);
  assert.equal((await readJsonBody(request(headers, "{invalid"), 100)).status, 400);
});
