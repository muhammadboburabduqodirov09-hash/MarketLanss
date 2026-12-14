import { calculateProductCatalog, calculateReturns } from "./data.js";

export function getPricingInputs(product, productPricing = [], returnRate = 0) {
  const saved = productPricing.find((item) => item.key === product.key);
  const reportedCommissionRate = product.profitability.revenue > 0
    ? product.profitability.fees / product.profitability.revenue
    : null;
  const commissionRate = Math.min(0.99, Math.max(0, saved?.commissionRate ?? reportedCommissionRate ?? 0));
  return {
    commissionRate,
    logisticsCost: saved?.logisticsCost ?? 0,
    returnRate: Number.isFinite(returnRate) ? returnRate : 0,
  };
}

export function calculateMinimumListingPrice({ unitCost, logisticsCost = 0, commissionRate = 0, returnRate = 0, targetMargin = 0, discountRate = 0 }) {
  const retainedRate = 1 - commissionRate - returnRate - targetMargin;
  const discountedRate = retainedRate * (1 - discountRate);
  if (![unitCost, logisticsCost, commissionRate, returnRate, targetMargin, discountRate].every(Number.isFinite)
    || unitCost < 0 || logisticsCost < 0 || commissionRate < 0 || returnRate < 0 || targetMargin < 0 || discountRate < 0
    || discountedRate <= 0) return null;
  return Math.ceil(((unitCost + logisticsCost) / discountedRate) * 100) / 100;
}

export function getPriceGuardSnapshot(store) {
  const imports = (store.imports || []).filter((item) => item.isActive !== false);
  const products = calculateProductCatalog(imports, store.stockOverrides || [], store.productCosts || []);
  const returnRate = calculateReturns(imports).returnRate ?? 0;
  const orderImports = imports.filter((item) => item.reportType === "orders");
  const snapshot = new Map();

  products.forEach((product) => {
    const saved = getPricingInputs(product, store.productPricing || [], returnRate);
    const multiplier = 1 - saved.commissionRate - saved.returnRate;
    const breakEvenPrice = product.profitability.unitCost === null || multiplier <= 0
      ? null
      : (product.profitability.unitCost + saved.logisticsCost) / multiplier;
    const latestSale = orderImports.reduce((latest, item) => {
      const observedDate = /^\d{4}-\d{2}-\d{2}$/.test(item.importedAt?.slice(0, 10) || "")
        ? item.importedAt.slice(0, 10)
        : "";
      return item.rows.reduce((current, row) => {
        if (String(row.sku || row.product || "").trim().toLowerCase() !== product.key) return current;
        const units = Number.isFinite(row.quantity) && row.quantity > 0 ? row.quantity : 1;
        const price = Number.isFinite(row.amount) ? row.amount / units : row.unitPrice;
        if (!Number.isFinite(price)) return current;
        const hasReportedDate = /^\d{4}-\d{2}-\d{2}$/.test(row.date || "");
        const date = hasReportedDate ? row.date : observedDate;
        if (!date) return current;
        return !current || date >= current.date ? { date, price, dateSource: hasReportedDate ? "report" : "import" } : current;
      }, latest);
    }, null);
    if (breakEvenPrice !== null) snapshot.set(product.key, {
      name: product.name,
      breakEvenPrice,
      latestSale,
    });
  });
  return snapshot;
}
