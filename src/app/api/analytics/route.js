import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/http";
import {
  buildInventoryAnalysisRequest,
  createOpenRouterCompletion,
  OPENROUTER_MODEL,
  openRouterConfigured,
  openRouterErrorCode,
  inventoryAnalysisRequestSchema,
  readAnalysis,
} from "@/lib/openrouter";

export const runtime = "nodejs";
export const maxDuration = 300;

const failureMessages = {
  auth: "OpenRouter rejected the API key. Check OPENROUTER_API_KEY.",
  rate_limit: "The OpenRouter rate limit was reached. Try again later.",
  connection: "Could not connect to OpenRouter. Check your internet connection and try again.",
  unavailable: "OpenRouter could not complete the analysis. Please try again.",
  refusal: "OpenRouter did not return an analysis for this data. Please try again.",
  invalid: "OpenRouter returned an incomplete analysis. Please try again.",
  unknown: "OpenRouter returned an unreadable analysis. Please try again.",
};

function jsonResponse(data, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  return jsonResponse({ configured: openRouterConfigured(), model: OPENROUTER_MODEL });
}

export async function POST(request) {
  const body = await readJsonBody(request, 256000);
  if (body.error) return jsonResponse({ error: body.error }, body.status);
  if (!openRouterConfigured()) {
    return jsonResponse({ error: "OpenRouter is not configured. Add OPENROUTER_API_KEY to .env.local and restart the app." }, 503);
  }

  const parsed = inventoryAnalysisRequestSchema.safeParse(body.data);
  if (!parsed.success) return jsonResponse({ error: "The inventory data is invalid or exceeds the supported limits." }, 400);

  const input = { ...parsed.data, currentMonth: new Date().toISOString().slice(0, 7) };
  let completion;
  try {
    completion = await createOpenRouterCompletion(buildInventoryAnalysisRequest(input), request.signal);
  } catch (error) {
    const code = openRouterErrorCode(error);
    return jsonResponse({ error: failureMessages[code] }, code === "rate_limit" ? 429 : 502);
  }

  const result = readAnalysis(completion);
  if (result.error) return jsonResponse({ error: failureMessages[result.error] }, 502);
  return jsonResponse(result.data);
}
