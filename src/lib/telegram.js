const botMessages = {
  en: {
    connected: "MarketLanss Telegram alerts are connected. This test message uses your selected app language.",
    reportedFor: "reported for {date}",
    importedOn: "observed in data imported on {date}",
    priceAlert: "Auto-Promo alert: {name} ({sku}) sold for {price}, {timing} — below its break-even price of {breakEven}.",
    lowStockAlert: "Low-stock alert: {name} ({sku}) has {stock} units. Estimated demand for the coming month: {forecast} units (recent trend ×{trend}; {seasonality}). The 37-day stock target is {target}; suggested reorder: {quantity} units.",
    seasonalHistory: "seasonality ×{factor}",
    seasonalUnavailable: "seasonality unavailable (not enough history)",
  },
  ru: {
    connected: "Уведомления MarketLanss в Telegram подключены. Это тестовое сообщение отправлено на выбранном вами языке приложения.",
    reportedFor: "указано за {date}",
    importedOn: "обнаружено в данных, импортированных {date}",
    priceAlert: "Автоакция: {name} ({sku}) продан за {price} ({timing}) — ниже точки безубыточности {breakEven}.",
    lowStockAlert: "Мало товара: {name} ({sku}) — осталось {stock} шт. Прогноз спроса на ближайший месяц: {forecast} шт. (недавняя динамика ×{trend}; {seasonality}). Целевой запас на 37 дней — {target} шт.; рекомендуется заказать {quantity} шт.",
    seasonalHistory: "сезонность ×{factor}",
    seasonalUnavailable: "сезонность не учтена (недостаточно данных)",
  },
  uz: {
    connected: "MarketLanss Telegram ogohlantirishlari ulandi. Bu sinov xabari ilovada tanlangan tilingizda yuborildi.",
    reportedFor: "{date} sanasi uchun hisobotda ko‘rsatilgan",
    importedOn: "{date} kuni import qilingan ma’lumotda aniqlangan",
    priceAlert: "Avtoaksiya ogohlantirishi: {name} ({sku}) {price} narxda sotildi ({timing}) — bu zararsizlik narxi {breakEven} dan past.",
    lowStockAlert: "Kam zaxira: {name} ({sku}) dan {stock} dona qoldi. Kelgusi oy uchun taxminiy talab: {forecast} dona (so‘nggi trend ×{trend}; {seasonality}). 37 kunlik maqsadli zaxira — {target} dona; tavsiya etilgan buyurtma — {quantity} dona.",
    seasonalHistory: "mavsumiylik ×{factor}",
    seasonalUnavailable: "mavsumiylik hisoblanmadi (ma’lumot yetarli emas)",
  },
};

function getBotMessages(language) {
  return botMessages[language] || botMessages.en;
}

function renderMessage(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
}

export function formatTelegramConnectedMessage(language) {
  return getBotMessages(language).connected;
}

export function formatTelegramPriceAlert(language, product, sale) {
  const messages = getBotMessages(language);
  const timingTemplate = sale.dateSource === "report" ? messages.reportedFor : messages.importedOn;
  return renderMessage(messages.priceAlert, {
    name: product.name,
    sku: product.sku || product.key,
    price: sale.price.toFixed(2),
    timing: renderMessage(timingTemplate, { date: sale.date }),
    breakEven: product.breakEvenPrice.toFixed(2),
  });
}

export function formatTelegramLowStockAlert(language, product) {
  const messages = getBotMessages(language);
  return renderMessage(messages.lowStockAlert, {
    name: product.name,
    sku: product.sku || product.key,
    stock: product.stock,
    forecast: product.forecastMonthlyDemand.toFixed(1),
    trend: product.trendMultiplier.toFixed(2),
    seasonality: product.hasSeasonalHistory
      ? renderMessage(messages.seasonalHistory, { factor: product.seasonalMultiplier.toFixed(2) })
      : messages.seasonalUnavailable,
    target: product.targetStock,
    quantity: product.recommendedReorder,
  });
}

export function getTelegramConfig(store) {
  const saved = store?.telegramConfig || {};
  return {
    botToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || saved.botToken || "",
    chatId: process.env.TELEGRAM_CHAT_ID?.trim() || saved.chatId || "",
    alertedProducts: saved.alertedProducts || {},
    alertedLowStock: saved.alertedLowStock || {},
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
