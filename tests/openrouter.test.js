import test from "node:test";
import assert from "node:assert/strict";
import {
  OPENROUTER_MODEL,
  buildChatRequest,
  buildInventoryAnalysisRequest,
  chatRequestSchema,
  inventoryAnalysisRequestSchema,
  inventoryAnalysisResponseSchema,
  openRouterErrorCode,
  readAnalysis,
  streamOpenRouterChat,
} from "../src/lib/openrouter.js";

const sampleProduct = {
  name: "Desk lamp",
  sku: "L-1",
  stock: 12,
  averageMonthlyDemand: 4,
  latestMonth: "2026-03",
  latestUnits: 6,
  change: 0.5,
  monthlySalesHistory: [{ month: "2026-02", units: 2 }, { month: "2026-03", units: 6 }],
};

const validAnalysis = {
  summary: "Recorded demand increased in March.",
  recommendations: [{
    title: "Check stock",
    action: "Compare the next month's stock with recent sales before reordering.",
    evidence: "Monthly sales increased from 2 to 6 units.",
    confidence: "low",
  }],
};

async function collect(iterable) {
  const events = [];
  for await (const event of iterable) events.push(event);
  return events;
}

test("uses the requested low-cost OpenRouter model and caps chat output", () => {
  assert.equal(OPENROUTER_MODEL, process.env.OPENROUTER_MODEL?.trim() || "openai/gpt-4o-mini");
  const request = buildChatRequest({
    language: "en",
    workspace: { marketplaceScope: { selected: ["Shop A"] } },
    messages: [{ role: "user", content: "Compare sales." }],
  });
  assert.equal(request.model, OPENROUTER_MODEL);
  assert.equal(request.stream, true);
  assert.equal(request.max_tokens, 700);
  assert.match(request.messages[0].content, /historical trends/);
  assert.match(request.messages[0].content, /no live web/);
  assert.match(request.messages[0].content, /selected marketplaces/);
  assert.match(request.messages[0].content, /workspace_data\.inventorySummary/);
  assert.match(request.messages[0].content, /manual stock edits/);
});

test("builds a bounded JSON inventory analysis request", () => {
  const parsed = inventoryAnalysisRequestSchema.safeParse({ language: "ru", products: [sampleProduct] });
  assert.equal(parsed.success, true);
  assert.equal("customerEmail" in parsed.data.products[0], false);
  const request = buildInventoryAnalysisRequest({
    language: "ru",
    marketSeasonContext: "Northern Hemisphere",
    currentMonth: "2026-11",
    products: [sampleProduct],
  });
  assert.equal(request.model, OPENROUTER_MODEL);
  assert.equal(request.response_format.type, "json_object");
  assert.equal(request.stream, false);
  assert.match(request.messages[0].content, /Russian/);
  assert.match(request.messages[1].content, /2026-11/);
  assert.equal(inventoryAnalysisResponseSchema.safeParse(validAnalysis).success, true);
});

test("validates analysis output and rejects malformed model responses", () => {
  assert.deepEqual(readAnalysis({ choices: [{ message: { content: JSON.stringify(validAnalysis) } }] }), { data: validAnalysis });
  assert.deepEqual(readAnalysis({ choices: [{ message: { content: "" } }] }), { error: "refusal" });
  assert.deepEqual(readAnalysis({ choices: [{ message: { content: "{bad json" } }] }), { error: "invalid" });
  assert.deepEqual(readAnalysis({ choices: [{ message: { content: JSON.stringify({ summary: "missing recommendations" }) } }] }), { error: "invalid" });
});

test("chat schema accepts only bounded user-last conversation histories", () => {
  assert.equal(chatRequestSchema.safeParse({
    language: "en",
    workspace: {},
    messages: [{ role: "user", content: "Which marketplace is growing?" }],
  }).success, true);
  assert.equal(chatRequestSchema.safeParse({
    language: "en",
    workspace: {},
    messages: [{ role: "assistant", content: "Answer" }],
  }).success, false);
});

test("streams OpenRouter text deltas and handles the stream terminator", async (t) => {
  const responseBody = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Market A "}}]}\n\n'));
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"is growing."}}]}\n\n'));
      controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  t.mock.method(globalThis, "fetch", async () => new Response(responseBody));
  assert.deepEqual(await collect(streamOpenRouterChat({}, new AbortController().signal)), [
    { type: "text", text: "Market A " },
    { type: "text", text: "is growing." },
    { type: "done" },
  ]);
});

test("flushes the last OpenRouter delta when the stream ends without a newline", async (t) => {
  const responseBody = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Final detail"}}]}'));
      controller.close();
    },
  });
  t.mock.method(globalThis, "fetch", async () => new Response(responseBody));
  assert.deepEqual(await collect(streamOpenRouterChat({}, new AbortController().signal)), [
    { type: "text", text: "Final detail" },
    { type: "done" },
  ]);
});

test("maps OpenRouter auth, rate-limit and availability errors", (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(openRouterErrorCode({ status: 401 }), "auth");
  assert.equal(openRouterErrorCode({ status: 429 }), "rate_limit");
  assert.equal(openRouterErrorCode({ status: 503 }), "unavailable");
});
