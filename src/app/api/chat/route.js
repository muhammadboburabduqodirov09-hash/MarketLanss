import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/http";
import { buildChatRequest, chatRequestSchema, openRouterConfigured, streamOpenRouterChat } from "@/lib/openrouter";

export const runtime = "nodejs";
export const maxDuration = 300;

function jsonResponse(data, status) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

// Streams newline-delimited JSON events ({type: "text" | "done" | "error"}) as OpenRouter writes the answer.
export async function POST(request) {
  const body = await readJsonBody(request, 200000);
  if (body.error) return jsonResponse({ error: body.error }, body.status);
  if (!openRouterConfigured()) return jsonResponse({ error: "not_configured" }, 503);

  const parsed = chatRequestSchema.safeParse(body.data);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);

  // Closing the tab or the browser cancelling the stream stops the OpenRouter request too.
  const cancel = new AbortController();
  const signal = AbortSignal.any([request.signal, cancel.signal]);
  const events = streamOpenRouterChat(buildChatRequest(parsed.data), signal);
  const encoder = new TextEncoder();

  return new Response(new ReadableStream({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    cancel() {
      cancel.abort();
    },
  }), {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
