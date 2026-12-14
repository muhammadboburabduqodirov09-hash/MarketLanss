// Curated marketplace picker: includes global platforms and key Central Asian/local options.
export const POPULAR_MARKETPLACES = [
  "Uzum Market",
  "Asaxiy",
  "Olcha",
  "ZoodMall",
  "Amazon",
  "eBay",
  "Etsy",
  "Shopify",
  "AliExpress",
  "Temu",
  "TikTok Shop",
  "Ozon",
  "Wildberries",
  "Kaspi.kz",
  "Trendyol",
];

export function normalizeMarketplaceName(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
