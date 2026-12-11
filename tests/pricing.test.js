import test from "node:test";
import assert from "node:assert/strict";
import { calculateMinimumListingPrice, getPriceGuardSnapshot } from "../src/lib/pricing.js";
import {
  formatTelegramConnectedMessage,
  formatTelegramLowStockAlert,
  formatTelegramPriceAlert,
  getTelegramConfig,
  resolveTelegramChatId,
} from "../src/lib/telegram.js";

test("solves listing price for target margin, commission, returns, logistics, and discount", () => {
  const price = calculateMinimumListingPrice({
    unitCost: 20,
    logisticsCost: 2,
    commissionRate: 0.1,
    returnRate: 0.1,
    targetMargin: 0.2,
    discountRate: 0.1,
  });
  assert.equal(price, 40.75);
  assert.equal(calculateMinimumListingPrice({
    unitCost: 20, commissionRate: 0.5, returnRate: 0.3, targetMargin: 0.2,
  }), null);
});

test("uses latest realized order amount and configured break-even inputs for price alerts", () => {
  const store = {
    imports: [
      { reportType: "orders", importedAt: "2026-02-02T12:00:00.000Z", rows: [
        { orderId: "A", sku: "L-1", product: "Lamp", quantity: 1, amount: 40, date: "2026-02-01" },
        { orderId: "B", sku: "L-1", product: "Lamp", quantity: 2, amount: 50 },
      ] },
      { reportType: "returns", rows: [{ orderId: "A", sku: "L-1", product: "Lamp" }] },
    ],
    productCosts: [{
      key: "l-1", effectiveDate: "2026-01-01", purchaseCost: 20,
      manufacturingCost: null, packagingCost: null, additionalCost: null,
    }],
    productPricing: [{ key: "l-1", commissionRate: 0.1, logisticsCost: 2 }],
  };
  const snapshot = getPriceGuardSnapshot(store);
  assert.deepEqual(snapshot.get("l-1").latestSale, { date: "2026-02-02", price: 25, dateSource: "import" });
  assert.equal(snapshot.get("l-1").breakEvenPrice, 55);
});

test("Telegram environment token auto-discovers the latest private chat that started the bot", async () => {
  const savedToken = process.env.TELEGRAM_BOT_TOKEN;
  const savedChatId = process.env.TELEGRAM_CHAT_ID;
  const savedFetch = globalThis.fetch;
  process.env.TELEGRAM_BOT_TOKEN = "123456:example-token";
  delete process.env.TELEGRAM_CHAT_ID;
  globalThis.fetch = async () => new Response(JSON.stringify({
    ok: true,
    result: [
      { message: { text: "/start", chat: { id: 100, type: "private" } } },
      { message: { text: "/start", chat: { id: 200, type: "group" } } },
      { message: { text: "/start", chat: { id: 300, type: "private" } } },
    ],
  }), { status: 200 });
  try {
    assert.equal(getTelegramConfig({}).environmentTokenConfigured, true);
    assert.equal(await resolveTelegramChatId(process.env.TELEGRAM_BOT_TOKEN), "300");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = savedToken;
    if (savedChatId === undefined) delete process.env.TELEGRAM_CHAT_ID;
    else process.env.TELEGRAM_CHAT_ID = savedChatId;
  }
});

test("Telegram messages use the selected language for connection, price, and stock alerts", () => {
  const product = {
    name: "Lamp",
    sku: "L-1",
    key: "l-1",
    stock: 3,
    forecastMonthlyDemand: 10.5,
    trendMultiplier: 1.25,
    seasonalMultiplier: 1.4,
    hasSeasonalHistory: true,
    targetStock: 13,
    recommendedReorder: 10,
    breakEvenPrice: 55,
  };
  const sale = { price: 40, date: "2026-02-01", dateSource: "report" };

  assert.match(formatTelegramConnectedMessage("ru"), /Уведомления/);
  assert.match(formatTelegramPriceAlert("ru", product, sale), /Автоакция/);
  const russianStockAlert = formatTelegramLowStockAlert("ru", product);
  assert.match(russianStockAlert, /Мало товара/);
  assert.match(russianStockAlert, /заказать 10 шт/);
  const uzbekStockAlert = formatTelegramLowStockAlert("uz", product);
  assert.match(uzbekStockAlert, /Kam zaxira/);
  assert.match(uzbekStockAlert, /10 dona/);
});
