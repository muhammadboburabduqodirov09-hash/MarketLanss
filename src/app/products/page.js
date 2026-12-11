"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { easeOut } from "@/components/motion";
import {
  AlignJustify,
  Boxes,
  LayoutGrid,
  List,
  Package,
  Search,
  Tag,
  TrendingUp,
  X,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, EmptyState, ErrorMessage, PageHeader, formatMoney } from "@/components/ui";
import { calculateProductCatalog, calculateReturns } from "@/lib/data";
import { calculateMinimumListingPrice, getPriceGuardSnapshot, getPricingInputs } from "@/lib/pricing";

const viewOptions = [
  { value: "cards", icon: LayoutGrid },
  { value: "rows", icon: List },
  { value: "compact", icon: AlignJustify },
];

const salesPeriods = ["week", "month", "year"];

function ProductPrice({ product, language }) {
  const hasDiscount = product.discountPercent > 0;
  const currentPrice = hasDiscount
    ? product.unitPrice * (1 - product.discountPercent / 100)
    : product.unitPrice;

  return (
    <span className="product-price">
      {hasDiscount && <del>{formatMoney(product.unitPrice, language)}</del>}
      <strong>{product.unitPrice === null ? "—" : formatMoney(currentPrice, language)}</strong>
    </span>
  );
}

function ProfitSummary({ product, language, t, compact = false }) {
  const profitability = product.profitability;
  if (!profitability?.costsAvailable) {
    return (
      <span className={`profit-summary profit-summary-missing ${compact ? "profit-summary-compact" : ""}`}>
        <span>{t("catalog.netProfit")}</span>
        <strong>—</strong>
        <small>{t("catalog.costMissingShort")}</small>
      </span>
    );
  }
  const positive = profitability.netProfit >= 0;
  const margin = profitability.netMargin === null ? null : profitability.netMargin * 100;
  return (
    <span className={`profit-summary ${positive ? "profit-summary-positive" : "profit-summary-negative"} ${compact ? "profit-summary-compact" : ""}`}>
      <span>{t("catalog.netProfit")}</span>
      <strong>{formatMoney(profitability.netProfit, language)}</strong>
      <small>{margin === null ? t("catalog.marginUnavailable") : `${margin.toFixed(1)}% ${t("catalog.netMargin").toLowerCase()}`}</small>
    </span>
  );
}

const dialogMotion = {
  initial: { opacity: 0, y: 16, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.16 } },
  transition: { duration: 0.26, ease: easeOut },
};
const sheetEase = [0.32, 0.72, 0, 1];
const sheetMotion = {
  initial: { y: "100%" },
  animate: { y: 0 },
  exit: { y: "100%", transition: { duration: 0.25, ease: sheetEase } },
  transition: { duration: 0.4, ease: sheetEase },
};

export default function ProductsPage() {
  const { imports, activeImports, stockOverrides, productCosts, productPricing, language, t, save, notify } = useApp();
  const [view, setView] = useState("cards");
  const [search, setSearch] = useState("");
  const [profitFilter, setProfitFilter] = useState("all");
  const [selectedKey, setSelectedKey] = useState("");
  const dialogRef = useRef(null);
  const savingRef = useRef(false);
  const [period, setPeriod] = useState("week");
  const [stockDraft, setStockDraft] = useState("");
  const [costDraft, setCostDraft] = useState({ purchase: "", manufacturing: "", packaging: "", additional: "", effectiveDate: "" });
  const [pricingDraft, setPricingDraft] = useState({ commission: "", logistics: "" });
  const [targetMargin, setTargetMargin] = useState(20);
  const [saving, setSaving] = useState(false);
  useEffect(() => { savingRef.current = saving; }, [saving]);
  const [error, setError] = useState("");
  const products = useMemo(
    () => calculateProductCatalog(activeImports, stockOverrides, productCosts),
    [activeImports, stockOverrides, productCosts],
  );
  const priceGuard = useMemo(
    () => getPriceGuardSnapshot({ imports: activeImports, stockOverrides, productCosts, productPricing }),
    [activeImports, stockOverrides, productCosts, productPricing],
  );
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSearch = !query || `${product.name} ${product.sku}`.toLowerCase().includes(query);
      const profitability = product.profitability;
      const matchesProfit = profitFilter === "all"
        || (profitFilter === "missing" && !profitability?.costsAvailable)
        || (profitFilter === "profitable" && profitability?.costsAvailable && profitability.netProfit > 0)
        || (profitFilter === "lowMargin" && profitability?.costsAvailable && profitability.netMargin !== null && profitability.netMargin < 0.1)
        || (profitFilter === "loss" && profitability?.costsAvailable && profitability.netProfit < 0);
      return matchesSearch && matchesProfit;
    });
  }, [products, search, profitFilter]);
  const selectedProduct = products.find((product) => product.key === selectedKey);
  const selectedGuard = selectedProduct ? priceGuard.get(selectedProduct.key) : null;
  const belowBreakEven = Boolean(selectedGuard?.latestSale && selectedGuard.latestSale.price < selectedGuard.breakEvenPrice);
  const returnRate = calculateReturns(activeImports).returnRate ?? 0;
  const selectedPricing = selectedProduct ? getPricingInputs(selectedProduct, productPricing, returnRate) : null;
  const breakEvenPrice = selectedProduct?.profitability?.costsAvailable
    ? calculateMinimumListingPrice({
      unitCost: selectedProduct.profitability.unitCost,
      logisticsCost: selectedPricing.logisticsCost,
      commissionRate: selectedPricing.commissionRate,
      returnRate: selectedPricing.returnRate,
      discountRate: (selectedProduct.discountPercent || 0) / 100,
    })
    : null;
  const targetListingPrice = selectedProduct?.profitability?.costsAvailable
    ? calculateMinimumListingPrice({
      unitCost: selectedProduct.profitability.unitCost,
      logisticsCost: selectedPricing.logisticsCost,
      commissionRate: selectedPricing.commissionRate,
      returnRate: selectedPricing.returnRate,
      targetMargin: targetMargin / 100,
      discountRate: (selectedProduct.discountPercent || 0) / 100,
    })
    : null;
  const dialogOpen = Boolean(selectedProduct);
  // Dialog keyboard contract: focus moves in, Tab stays inside, Escape closes, focus returns to the opener.
  useEffect(() => {
    if (!dialogOpen) return undefined;
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.querySelector("button")?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") { if (!savingRef.current) setSelectedKey(""); return; }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = dialog.querySelectorAll("button:not(:disabled), input:not(:disabled)");
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialog.contains(document.activeElement)) { event.preventDefault(); first?.focus(); return; }
      if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); opener?.focus?.(); };
  }, [dialogOpen]);
  // Phones show the dialog as a bottom sheet, so it rises from the edge it is attached to. Only read after a click, never on the server.
  const sheet = Boolean(selectedProduct) && window.matchMedia("(max-width: 680px)").matches;

  function openProduct(product) {
    setSelectedKey(product.key);
    setStockDraft(product.stock === null ? "" : String(product.stock));
    const current = [...productCosts]
      .filter((cost) => cost.key === product.key)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
    setCostDraft({
      purchase: current?.purchaseCost == null ? "" : String(current.purchaseCost),
      manufacturing: current?.manufacturingCost == null ? "" : String(current.manufacturingCost),
      packaging: current?.packagingCost == null ? "" : String(current.packagingCost),
      additional: current?.additionalCost == null ? "" : String(current.additionalCost),
      effectiveDate: current?.effectiveDate || new Date().toISOString().slice(0, 10),
    });
    const pricing = productPricing.find((item) => item.key === product.key);
    const historicalCommission = product.profitability.revenue > 0
      ? product.profitability.fees / product.profitability.revenue
      : 0;
    setPricingDraft({
      commission: String((Math.min(0.99, pricing?.commissionRate ?? historicalCommission) * 100).toFixed(2)),
      logistics: String(pricing?.logisticsCost ?? 0),
    });
    setTargetMargin(20);
    setPeriod("week");
    setError("");
  }

  async function savePricing(event) {
    event.preventDefault();
    if (!selectedProduct) return;
    const commissionRate = Number(pricingDraft.commission) / 100;
    const logisticsCost = Number(pricingDraft.logistics);
    if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 0.99
      || !Number.isFinite(logisticsCost) || logisticsCost < 0) {
      setError(t("catalog.pricingInvalid"));
      return;
    }
    const nextPricing = [
      ...productPricing.filter((item) => item.key !== selectedProduct.key),
      { key: selectedProduct.key, commissionRate, logisticsCost },
    ];
    setSaving(true);
    setError("");
    try {
      await save(imports, language, stockOverrides, productCosts, nextPricing);
      notify(t("catalog.pricingSaved"));
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveStock() {
    const stockQuantity = Number(stockDraft);
    if (!selectedProduct || !Number.isSafeInteger(stockQuantity) || stockQuantity < 0) return;
    const nextOverrides = [
      ...stockOverrides.filter((item) => item.key !== selectedProduct.key),
      { key: selectedProduct.key, stockQuantity },
    ];
    setSaving(true);
    setError("");
    try {
      await save(imports, language, nextOverrides);
      notify(t("catalog.stockSaved"));
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveProductCosts(event) {
      event.preventDefault();
      if (!selectedProduct || !/^\d{4}-\d{2}-\d{2}$/.test(costDraft.effectiveDate)) return;
      const optionalCost = (value) => {
        if (String(value ?? "").trim() === "") return null;
        const number = Number(value);
        return Number.isFinite(number) && number >= 0 ? number : null;
      };
      const record = {
        key: selectedProduct.key,
        effectiveDate: costDraft.effectiveDate,
        purchaseCost: optionalCost(costDraft.purchase),
        manufacturingCost: optionalCost(costDraft.manufacturing),
        packagingCost: optionalCost(costDraft.packaging),
        additionalCost: optionalCost(costDraft.additional),
      };
      if ([record.purchaseCost, record.manufacturingCost, record.packagingCost, record.additionalCost].every((value) => value === null)) {
        setError(t("catalog.costRequired"));
        return;
      }
      const nextCosts = [
        ...productCosts.filter((item) => !(item.key === record.key && item.effectiveDate === record.effectiveDate)),
        record,
      ];
      setSaving(true);
      setError("");
      try {
        await save(imports, language, stockOverrides, nextCosts);
        notify(t("catalog.costSaved"));
      } catch (saveError) {
        setError(saveError.message);
      } finally {
        setSaving(false);
      }
  }

  function productAction(product) {
    return (
      <button
        className="product-open-button"
        onClick={() => openProduct(product)}
        aria-label={`${t("catalog.details")}: ${product.name}`}
      >
        {t("catalog.details")}
      </button>
    );
  }

  function renderCard(product) {
    const guard = priceGuard.get(product.key);
    const belowBreakEven = Boolean(guard?.latestSale && guard.latestSale.price < guard.breakEvenPrice);
    return (
      <Card className="product-card" key={product.key}>
        <div className="product-card-art"><Package size={23} /></div>
        <div className="product-card-content">
          <div className="product-card-title">
            <div><h2>{product.name}</h2><small>{product.sku || t("catalog.noSku")}</small></div>
            <div className="product-card-badges">
              {belowBreakEven && <Badge tone="danger">{t("catalog.belowBreakEven")}</Badge>}
              {product.discountPercent > 0 && <Badge tone="success">-{product.discountPercent}%</Badge>}
            </div>
          </div>
          <ProductPrice product={product} language={language} />
          <div className="product-card-meta">
            <span>{t("catalog.stock")}</span><strong>{product.stock ?? "—"}</strong>
            <span>{t("catalog.unitsSoldYear")}</span><strong>{product.sales.year}</strong>
          </div>
          <ProfitSummary product={product} language={language} t={t} />
          {product.promotion && <p className="product-promotion"><Tag size={13} />{product.promotion}</p>}
          {productAction(product)}
        </div>
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={t("catalog.title")} description={t("catalog.description")} />
      <Card className="product-catalog">
        <div className="product-toolbar">
          <label className="search-field product-search">
            <Search size={15} />
            <span className="sr-only">{t("catalog.search")}</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("catalog.search")} />
          </label>
          <span className="product-count">{filteredProducts.length} {t("catalog.productCount")}</span>
          <label className="field product-profit-filter">
            <span className="sr-only">{t("catalog.profitFilter")}</span>
            <select value={profitFilter} onChange={(event) => setProfitFilter(event.target.value)} aria-label={t("catalog.profitFilter")}>
              <option value="all">{t("catalog.profitFilterAll")}</option>
              <option value="profitable">{t("catalog.profitFilterProfitable")}</option>
              <option value="lowMargin">{t("catalog.profitFilterLowMargin")}</option>
              <option value="loss">{t("catalog.profitFilterLoss")}</option>
              <option value="missing">{t("catalog.profitFilterMissing")}</option>
            </select>
          </label>
          <div className="product-view-switch" role="group" aria-label={t("catalog.displayMode")}>
            {viewOptions.map(({ value, icon: Icon }) => (
              <button
                key={value}
                type="button"
                className={view === value ? "product-view-active" : ""}
                onClick={() => setView(value)}
                aria-label={t(`catalog.view.${value}`)}
                aria-pressed={view === value}
              ><Icon size={16} /></button>
            ))}
          </div>
        </div>

        {filteredProducts.length ? view === "cards" ? (
          <div className="product-grid">{filteredProducts.map(renderCard)}</div>
        ) : view === "rows" ? (
          <div className="data-table-wrap">
            <table className="data-table product-table">
              <thead><tr>
                <th>{t("product")}</th><th>{t("catalog.price")}</th><th>{t("catalog.stock")}</th>
                <th>{t("catalog.unitsSoldYear")}</th><th>{t("catalog.grossProfit")}</th><th>{t("catalog.netProfit")}</th><th>{t("catalog.promotion")}</th><th>{t("actions")}</th>
              </tr></thead>
              <tbody>{filteredProducts.map((product) => (
                <tr key={product.key}>
                  <td className="product-table-name"><strong>{product.name}</strong><small>{product.sku || t("catalog.noSku")}</small></td>
                  <td><ProductPrice product={product} language={language} /></td>
                  <td>{product.stock ?? "—"}</td>
                  <td>{product.sales.year}</td>
                  <td>{product.profitability?.costsAvailable ? formatMoney(product.profitability.grossProfit, language) : "—"}</td>
                  <td>{product.profitability?.costsAvailable ? <ProfitSummary product={product} language={language} t={t} compact /> : "—"}</td>
                  <td>{product.promotion || (product.discountPercent > 0 ? `-${product.discountPercent}%` : "—")}</td>
                  <td>{productAction(product)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <div className="product-compact-list">{filteredProducts.map((product) => (
            <div className="product-compact-row" key={product.key}>
              <div><strong>{product.name}</strong><small>{product.sku || t("catalog.noSku")}</small></div>
              <ProductPrice product={product} language={language} />
              <span>{t("catalog.stock")}: <strong>{product.stock ?? "—"}</strong></span>
              <span>{t("catalog.unitsSoldYear")}: <strong>{product.sales.year}</strong></span>
              <ProfitSummary product={product} language={language} t={t} compact />
              {productAction(product)}
            </div>
          ))}</div>
        ) : (
          <EmptyState
            title={search ? t("catalog.noMatches") : t("catalog.emptyTitle")}
            description={search ? t("catalog.noMatchesDescription") : t("catalog.emptyDescription")}
            action={!search && <a className="text-link" href="/import">{t("importData")} →</a>}
          />
        )}
      </Card>

      <AnimatePresence>
      {selectedProduct && (
        <motion.div className="product-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedKey("");
        }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.16 } }} transition={{ duration: 0.2 }}>
          <motion.section
            ref={dialogRef}
            className="product-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-detail-title"
            {...(sheet ? sheetMotion : dialogMotion)}
          >
            <div className="product-detail-heading">
              <div><span className="product-detail-icon"><Boxes size={19} /></span>
                <div><h2 id="product-detail-title">{selectedProduct.name}</h2><small>{selectedProduct.sku || t("catalog.noSku")}</small></div>
              </div>
              <button className="icon-button" onClick={() => setSelectedKey("")} aria-label={t("close")}><X size={17} /></button>
            </div>
            <div className="product-detail-body">
              <div className="product-detail-stats">
                <div><span>{t("catalog.price")}</span><ProductPrice product={selectedProduct} language={language} /></div>
                <div><span>{t("catalog.stock")}</span><strong>{selectedProduct.stock ?? "—"}</strong></div>
                <div><span>{t("catalog.popularity")}</span><strong><TrendingUp size={14} />{selectedProduct.sales.year}</strong></div>
              </div>
              <section className="product-detail-section">
                <div className="product-detail-section-heading"><h3>{t("catalog.sales")}</h3>
                  <div className="product-period-switch" role="group" aria-label={t("catalog.salesPeriod")}>
                    {salesPeriods.map((value) => <button
                      type="button"
                      key={value}
                      className={period === value ? "product-period-active" : ""}
                      onClick={() => setPeriod(value)}
                      aria-pressed={period === value}
                    >{t(`catalog.period.${value}`)}</button>)}
                  </div>
                </div>
                <div className="product-sales-total"><strong>{selectedProduct.sales[period]}</strong><span>{t("catalog.unitsSold")}</span></div>
              </section>
              <section className="product-detail-section">
                <h3>{t("catalog.descriptionLabel")}</h3>
                <p className="product-description">{selectedProduct.description || t("catalog.noDescription")}</p>
              </section>
              <section className="product-detail-section">
                <h3>{t("catalog.promotion")}</h3>
                {selectedProduct.promotion || selectedProduct.discountPercent > 0 ? (
                  <div className="product-promotion-detail"><Tag size={15} />
                    <span>{selectedProduct.promotion || t("catalog.discount")}</span>
                    {selectedProduct.discountPercent > 0 && <Badge tone="success">-{selectedProduct.discountPercent}%</Badge>}
                  </div>
                ) : <p className="muted">{t("catalog.noPromotion")}</p>}
              </section>
              <section className="product-detail-section">
                <h3>{t("catalog.profitability")}</h3>
                {selectedProduct.profitability?.costsAvailable ? (
                  <div className="product-profit-grid">
                    <div><span>{t("catalog.revenue")}</span><strong>{formatMoney(selectedProduct.profitability.revenue, language)}</strong></div>
                    <div><span>{t("catalog.cogs")}</span><strong>{formatMoney(selectedProduct.profitability.cogs, language)}</strong></div>
                    <div><span>{t("catalog.grossProfit")}</span><strong className={selectedProduct.profitability.grossProfit >= 0 ? "positive-value" : "negative-value"}>{formatMoney(selectedProduct.profitability.grossProfit, language)}</strong></div>
                    <div><span>{t("catalog.netProfit")}</span><strong className={selectedProduct.profitability.netProfit >= 0 ? "positive-value" : "negative-value"}>{formatMoney(selectedProduct.profitability.netProfit, language)}</strong></div>
                    <div><span>{t("catalog.grossMargin")}</span><strong>{selectedProduct.profitability.grossMargin === null ? "—" : `${(selectedProduct.profitability.grossMargin * 100).toFixed(1)}%`}</strong></div>
                    <div><span>{t("catalog.netMargin")}</span><strong>{selectedProduct.profitability.netMargin === null ? "—" : `${(selectedProduct.profitability.netMargin * 100).toFixed(1)}%`}</strong></div>
                  </div>
                ) : <p className="muted">{t("catalog.costMissing")}</p>}
                {selectedProduct.profitability?.costsAvailable && (
                  <p className="product-profit-guidance">
                    {selectedProduct.profitability.netProfit >= 0
                      ? selectedProduct.profitability.netMargin !== null && selectedProduct.profitability.netMargin < 0.1
                        ? t("catalog.guidanceLowMargin")
                        : t("catalog.guidanceProfitable")
                      : t("catalog.guidanceLoss")}
                  </p>
                )}
              </section>
              {selectedProduct.profitability?.costsAvailable && (
                <section className="product-detail-section">
                  <h3>{t("catalog.targetPricing")}</h3>
                  <p className="muted product-pricing-help">{t("catalog.targetPricingHelp")}</p>
                  <div className="product-pricing-grid">
                    <div><span>{t("catalog.breakEvenPrice")}</span><strong>{breakEvenPrice === null ? "—" : formatMoney(breakEvenPrice, language)}</strong></div>
                    <div><span>{t("catalog.minimumListingPrice")}</span><strong>{targetListingPrice === null ? "—" : formatMoney(targetListingPrice, language)}</strong></div>
                  </div>
                  {selectedGuard?.latestSale && (
                    <div className={`message ${belowBreakEven ? "message-error" : "message-info"}`}>
                      {t("catalog.latestRealizedPrice")}: <strong>{formatMoney(selectedGuard.latestSale.price, language)}</strong>
                      {belowBreakEven && ` · ${t("catalog.belowBreakEven")}`}
                    </div>
                  )}
                  <label className="field product-margin-slider">
                    <span>{t("catalog.targetMargin")}: <strong>{targetMargin}%</strong></span>
                    <input type="range" min="0" max="60" step="1" value={targetMargin} onChange={(event) => setTargetMargin(Number(event.target.value))} />
                  </label>
                  {targetListingPrice === null && <div className="message message-error">{t("catalog.targetMarginUnavailable")}</div>}
                  <form className="product-pricing-form" onSubmit={savePricing}>
                    <label className="field">{t("catalog.commissionPercent")}<input type="number" min="0" max="99" step="0.01" value={pricingDraft.commission} onChange={(event) => setPricingDraft((current) => ({ ...current, commission: event.target.value }))} required /></label>
                    <label className="field">{t("catalog.logisticsPerUnit")}<input type="number" min="0" step="0.01" value={pricingDraft.logistics} onChange={(event) => setPricingDraft((current) => ({ ...current, logistics: event.target.value }))} required /></label>
                    <Button type="submit" variant="secondary" disabled={saving}>{saving ? t("catalog.saving") : t("catalog.savePricing")}</Button>
                  </form>
                  <p className="muted product-pricing-help">{t("catalog.pricingAssumptions")
                    .replace("{commission}", `${(selectedPricing.commissionRate * 100).toFixed(1)}%`)
                    .replace("{returns}", `${(selectedPricing.returnRate * 100).toFixed(1)}%`)}</p>
                </section>
              )}
              <form className="product-cost-form" onSubmit={saveProductCosts}>
                <h3>{t("catalog.costTitle")}</h3>
                <div className="product-cost-grid">
                  <label className="field">{t("catalog.effectiveDate")}<input type="date" required value={costDraft.effectiveDate} onChange={(event) => setCostDraft((current) => ({ ...current, effectiveDate: event.target.value }))} /></label>
                  <label className="field">{t("catalog.purchaseCost")}<input type="number" min="0" step="0.01" value={costDraft.purchase} onChange={(event) => setCostDraft((current) => ({ ...current, purchase: event.target.value }))} /></label>
                  <label className="field">{t("catalog.manufacturingCost")}<input type="number" min="0" step="0.01" value={costDraft.manufacturing} onChange={(event) => setCostDraft((current) => ({ ...current, manufacturing: event.target.value }))} /></label>
                  <label className="field">{t("catalog.packagingCost")}<input type="number" min="0" step="0.01" value={costDraft.packaging} onChange={(event) => setCostDraft((current) => ({ ...current, packaging: event.target.value }))} /></label>
                  <label className="field">{t("catalog.additionalCost")}<input type="number" min="0" step="0.01" value={costDraft.additional} onChange={(event) => setCostDraft((current) => ({ ...current, additional: event.target.value }))} /></label>
                </div>
                <p className="muted" style={{ margin: "8px 0" }}>{t("catalog.costHelp")}</p>
                <Button type="submit" disabled={saving}>{saving ? t("catalog.saving") : t("catalog.saveCost")}</Button>
              </form>
              <form className="product-stock-form" onSubmit={(event) => { event.preventDefault(); saveStock(); }}>
                <label className="field">{t("catalog.editStock")}
                  <input type="number" min="0" max="100000000" step="1" required value={stockDraft} onChange={(event) => setStockDraft(event.target.value)} />
                </label>
                <Button type="submit" disabled={saving || stockDraft === "" || !Number.isSafeInteger(Number(stockDraft)) || Number(stockDraft) < 0}>
                  {saving ? t("catalog.saving") : t("catalog.saveStock")}
                </Button>
              </form>
              <ErrorMessage>{error}</ErrorMessage>
            </div>
          </motion.section>
        </motion.div>
      )}
      </AnimatePresence>
    </>
  );
}
