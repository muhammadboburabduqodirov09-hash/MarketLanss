import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/gemini";
import { loadStore, saveStore } from "@/lib/store";
import { formatTelegramConnectedMessage, resolveTelegramChatId, sendTelegramMessage } from "@/lib/telegram";

export const runtime = "nodejs";

const setupSchema = z.object({
  botToken: z.string().trim().min(20).max(256),
  chatId: z.string().trim().min(1).max(100).optional(),
});

export async function POST(request) {
  const body = await readJsonBody(request, 1024);
  if (body.error) return NextResponse.json({ error: body.error }, { status: body.status });
  try {
    const store = await loadStore();
    const environmentToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    let config;
    if (environmentToken) {
      const chatId = process.env.TELEGRAM_CHAT_ID?.trim()
        || store.telegramConfig?.chatId
        || await resolveTelegramChatId(environmentToken);
      if (!chatId) {
        return NextResponse.json({ error: "Open your bot in Telegram, press Start, then try connecting again." }, { status: 400 });
      }
      config = { botToken: environmentToken, chatId };
    } else {
      const parsed = setupSchema.safeParse(body.data);
      if (!parsed.success) return NextResponse.json({ error: "Enter a valid Telegram bot token." }, { status: 400 });
      const chatId = parsed.data.chatId || await resolveTelegramChatId(parsed.data.botToken);
      if (!chatId) {
        return NextResponse.json({ error: "Open your bot in Telegram and press Start, then try connecting again." }, { status: 400 });
      }
      config = { ...parsed.data, chatId };
    }

    await sendTelegramMessage(config, formatTelegramConnectedMessage(store.language));
    const savedConfig = { ...(store.telegramConfig || {}), chatId: config.chatId };
    if (!environmentToken) savedConfig.botToken = config.botToken;
    else delete savedConfig.botToken;
    await saveStore({
      ...store,
      telegramConfig: { ...savedConfig, alertedProducts: store.telegramConfig?.alertedProducts || {} },
    });
    return NextResponse.json({ ok: true, configured: true });
  } catch (error) {
    console.error("Could not configure Telegram price alerts.");
    return NextResponse.json({ error: error.message || "Could not connect to Telegram." }, { status: 502 });
  }
}
