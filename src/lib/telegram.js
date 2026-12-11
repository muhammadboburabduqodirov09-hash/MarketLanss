export function getTelegramConfig(store) {
  const saved = store?.telegramConfig || {};
  return {
    botToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || saved.botToken || "",
    chatId: process.env.TELEGRAM_CHAT_ID?.trim() || saved.chatId || "",
    alertedProducts: saved.alertedProducts || {},
    environmentTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  };
}

export async function resolveTelegramChatId(botToken) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`, {
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error("Could not connect to Telegram.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok || !Array.isArray(result.result)) {
    throw new Error(result?.description || `Telegram returned HTTP ${response.status}.`);
  }
  const start = [...result.result].reverse().find((update) => {
    const message = update.message;
    return message?.chat?.type === "private" && /^\/start(?:@\w+)?(?:\s|$)/.test(message.text || "");
  });
  return start ? String(start.message.chat.id) : "";
}

export async function sendTelegramMessage(config, text) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: config.chatId, text }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error("Could not connect to Telegram.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    throw new Error(result?.description || `Telegram returned HTTP ${response.status}.`);
  }
}
