export async function readJsonBody(request, maxLength) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return { status: 403, error: "Cross-origin requests are not allowed." };
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return { status: 415, error: "Send the request as JSON." };
  }
  const body = await request.text();
  if (body.length > maxLength) return { status: 413, error: "The request is too large." };
  try {
    return { data: JSON.parse(body) };
  } catch {
    return { status: 400, error: "The request contains invalid JSON." };
  }
}
