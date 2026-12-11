import { NextResponse } from "next/server";
import { z } from "zod";
import { calculateInventoryInsights } from "@/lib/data";
import { readJsonBody } from "@/lib/http";
import { getActiveImports } from "@/lib/imports";
import { getPriceGuardSnapshot } from "@/lib/pricing";
import { loadStore, saveStore } from "@/lib/store";
import {
  formatTelegramConnectedMessage,
  formatTelegramLowStockAlert,
  formatTelegramPriceAlert,
  getTelegramConfig,
  resolveTelegramChatId,
  sendTelegramMessage,
} from "@/lib/telegram";

export const runtime = "nodejs";
const schema = z.object({
  imports: z.array(z.object({
    id: z.string().max(100),
    fileName: z.string().max(255),
    reportType: z.enum(["orders", "payments", "returns", "products", "feedback"]),
    importedAt: z.string().max(50),
    fileHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    rows: z.array(z.record(z.string(), z.unknown())).max(100000),
    warnings: z.array(z.union([
      z.string().max(500),
      z.object({ key: z.string().max(100), count: z.number().int().nonnegative().optional() }),
    ])).max(100),
    isActive: z.boolean().default(true),
    isDemo: z.boolean().optional(),
    sourceHeaders: z.array(z.string().max(256)).max(1000).optional(),
  })).max(250),
  stockOverrides: z.array(z.object({
    key: z.string().max(256),
    stockQuantity: z.number().int().min(0).max(100000000),
  })).max(100000).default([]),
  productCosts: z.array(z.object({
    key: z.string().max(256),
    effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    purchaseCost: z.number().nonnegative().max(100000000).nullable(),
    manufacturingCost: z.number().nonnegative().max(100000000).nullable(),
    packagingCost: z.number().nonnegative().max(100000000).nullable(),
    additionalCost: z.number().nonnegative().max(100000000).nullable(),
  })).max(100000).default([]),
  productPricing: z.array(z.object({
    key: z.string().max(256),
    commissionRate: z.number().min(0).max(0.99),
    logisticsCost: z.number().nonnegative().max(100000000),
  })).max(100000).default([]),
  selectedMarketplaces: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  language: z.enum(["en", "ru", "uz"]).default("en"),
});

export async function GET() {
  try {
    const store = await loadStore();
    const { telegramConfig, ...publicStore } = store;
    const config = getTelegramConfig({ telegramConfig });
    return NextResponse.json({
      ...publicStore,
      telegramConfigured: Boolean(config.botToken && config.chatId),
      telegramEnvironmentTokenConfigured: config.environmentTokenConfigured,
    });
  } catch (error) {
    console.error("Failed to load marketplace data.", error);
    return NextResponse.json({ error: "Could not read the data store." }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await readJsonBody(request, 5_000_000);
    if (body.error) return NextResponse.json({ error: body.error }, { status: body.status });
    const parsed = schema.safeParse(body.data);
    if (!parsed.success) return NextResponse.json({ error: "The submitted data did not pass validation.", details: parsed.error.issues }, { status: 400 });
    const previous = await loadStore();
    const next = { ...parsed.data, telegramConfig: previous.telegramConfig };
    await saveStore(next);

    let telegramWarning = "";
    let telegramConfigChanged = false;
    let config = getTelegramConfig(next);
    if (config.botToken && !config.chatId) {
      try {
        const chatId = await resolveTelegramChatId(config.botToken);
        if (!chatId) {
          telegramWarning = "Telegram token is set. Open your bot and send /start, then connect it in Settings.";
        } else {
          config = { ...config, chatId };
          next.telegramConfig = { ...(next.telegramConfig || {}), chatId };
          if (config.environmentTokenConfigured) delete next.telegramConfig.botToken;
          telegramConfigChanged = true;
          await sendTelegramMessage(config, formatTelegramConnectedMessage(next.language));
        }
      } catch (telegramError) {
        telegramWarning = `Telegram setup failed: ${telegramError.message}`;
      }
    }
    if (config.botToken && config.chatId) {
      const currentSnapshot = getPriceGuardSnapshot(next);
      const alertState = { ...config.alertedProducts };
      let stateChanged = false;
      for (const key of Object.keys(alertState)) {
        if (!currentSnapshot.has(key)) {
          delete alertState[key];
          stateChanged = true;
        }
      }
      for (const [key, current] of currentSnapshot) {
        const sale = current.latestSale;
        const belowBreakEven = sale && current.breakEvenPrice !== null && sale.price < current.breakEvenPrice;
        if (!belowBreakEven) {
          if (alertState[key]) {
            delete alertState[key];
            stateChanged = true;
          }
          continue;
        }
        if (alertState[key]) continue;
        try {
          await sendTelegramMessage(config, formatTelegramPriceAlert(next.language, current, sale));
          alertState[key] = true;
          stateChanged = true;
        } catch (telegramError) {
          telegramWarning = `Data saved, but Telegram price alert failed: ${telegramError.message}`;
        }
      }
      const currentInventory = calculateInventoryInsights(
        getActiveImports(next.imports),
        new Date(),
        next.stockOverrides,
      );
      const lowStockState = { ...config.alertedLowStock };
      const currentInventoryKeys = new Set(currentInventory.map((product) => product.key));
      for (const key of Object.keys(lowStockState)) {
        if (!currentInventoryKeys.has(key)) {
          delete lowStockState[key];
          stateChanged = true;
        }
      }
      for (const product of currentInventory) {
        if (!(product.recommendedReorder > 0)) {
          if (lowStockState[product.key]) {
            delete lowStockState[product.key];
            stateChanged = true;
          }
          continue;
        }
        if (lowStockState[product.key]) continue;
        try {
          await sendTelegramMessage(config, formatTelegramLowStockAlert(next.language, product));
          lowStockState[product.key] = true;
          stateChanged = true;
        } catch (telegramError) {
          telegramWarning = `Data saved, but Telegram low-stock alert failed: ${telegramError.message}`;
        }
      }
      if (stateChanged || telegramConfigChanged) {
        next.telegramConfig = {
          ...(next.telegramConfig || {}),
          alertedProducts: alertState,
          alertedLowStock: lowStockState,
        };
        if (config.environmentTokenConfigured) delete next.telegramConfig.botToken;
        await saveStore(next);
      }
    }
    return NextResponse.json({ ok: true, telegramWarning, telegramConfigured: Boolean(config.botToken && config.chatId) });
  } catch (error) {
    console.error("Failed to save marketplace data.", error);
    return NextResponse.json({ error: "Could not save data." }, { status: 500 });
  }
}
