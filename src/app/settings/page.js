"use client";

import { useRef, useState } from "react";
import { BellRing, FileSpreadsheet, FileUp, LoaderCircle } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Button, Card, ErrorMessage, PageHeader, SuccessMessage } from "@/components/ui";
import { createInventoryImport, getMarketplaceNames, parseUpload } from "@/lib/data";
import { POPULAR_MARKETPLACES, normalizeMarketplaceName } from "@/lib/marketplaces";

export default function SettingsPage() {
  const {
    imports, stockOverrides, productCosts, productPricing, selectedMarketplaces, language, t, save, notify, telegramConfigured,
    telegramEnvironmentTokenConfigured, setTelegramConfigured,
  } = useApp();
  const inventoryFileInput = useRef(null);
  const [inventoryFile, setInventoryFile] = useState(null);
  const [inventoryBusy, setInventoryBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [marketplaceDraft, setMarketplaceDraft] = useState(null);
  const [marketplaceSearch, setMarketplaceSearch] = useState("");
  const [marketplaceBusy, setMarketplaceBusy] = useState(false);
  const [marketplaceError, setMarketplaceError] = useState("");
  const [marketplaceSuccess, setMarketplaceSuccess] = useState("");
  const [botToken, setBotToken] = useState("");
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [telegramError, setTelegramError] = useState("");
  const [telegramSuccess, setTelegramSuccess] = useState("");
  const activeInventory = imports.filter((item) => item.reportType === "products" && item.isActive !== false).at(-1);
  const importedMarketplaces = getMarketplaceNames(imports.filter((item) => item.isActive !== false));
  const marketplaceOptions = [...new Set([...POPULAR_MARKETPLACES, ...importedMarketplaces, ...selectedMarketplaces])];

  const draftMarketplaces = marketplaceDraft ?? selectedMarketplaces;
  const filteredMarketplaces = marketplaceOptions.filter((name) => name.toLowerCase().includes(marketplaceSearch.trim().toLowerCase()));
  function toggleMarketplace(name, checked) {
    const current = marketplaceDraft ?? selectedMarketplaces;
    const matchingName = current.find((value) => value.toLocaleLowerCase() === name.toLocaleLowerCase()) || name;
    setMarketplaceDraft(checked
      ? (current.some((value) => value.toLocaleLowerCase() === name.toLocaleLowerCase()) ? current : [...current, name])
      : current.filter((value) => value.toLocaleLowerCase() !== matchingName.toLocaleLowerCase()));
  }
  function addCustomMarketplace() {
    const enteredName = normalizeMarketplaceName(marketplaceSearch);
    if (!enteredName) return;
    const knownName = marketplaceOptions.find((name) => name.toLocaleLowerCase() === enteredName.toLocaleLowerCase()) || enteredName;
    toggleMarketplace(knownName, true);
    setMarketplaceSearch("");
  }

  async function saveMarketplaceSettings(event) {
    event.preventDefault();
    setMarketplaceBusy(true);
    setMarketplaceError("");
    setMarketplaceSuccess("");
    try {
      await save(imports, language, stockOverrides, productCosts, productPricing, draftMarketplaces);
      setMarketplaceDraft(null);
      setMarketplaceSuccess(t("aiMarketplaceSaved"));
      notify(t("aiMarketplaceSaved"));
    } catch (saveError) {
      setMarketplaceError(saveError.message);
    } finally {
      setMarketplaceBusy(false);
    }
  }

  async function deleteData() {
    if (!window.confirm(t("deleteAllConfirm"))) return;
    setError("");
    setSuccess("");
    try {
      await save([]);
      setSuccess(t("noImports"));
      notify(t("noImports"));
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  async function replaceInventory(event) {
    event.preventDefault();
    if (!inventoryFile) return;
    setError("");
    setSuccess("");
    setInventoryBusy(true);
    try {
      const parsed = await parseUpload(inventoryFile);
      const inventoryImport = createInventoryImport({
        fileName: inventoryFile.name,
        headers: parsed.headers,
        rows: parsed.rows,
        parseWarnings: parsed.parseWarnings,
      });
      const previousImports = imports.map((item) => item.reportType === "products" && item.isActive !== false
        ? { ...item, isActive: false }
        : item);
      await save([...previousImports, { ...inventoryImport, isActive: true }], language, stockOverrides);
      setInventoryFile(null);
      if (inventoryFileInput.current) inventoryFileInput.current.value = "";
      setSuccess(t("inventorySourceDone"));
      notify(t("inventorySourceDone"));
    } catch (importError) {
      const message = importError.message;
      if (message === "INVENTORY_COLUMNS") setError(t("inventorySourceColumnsError"));
      else if (message === "INVENTORY_ROWS") setError(t("inventorySourceRowsError"));
      else if (message.startsWith("Choose a CSV")) setError(t("typeError"));
      else if (message.startsWith("Files must be")) setError(t("sizeError"));
      else if (message.includes("100,000")) setError(t("rowLimitError"));
      else if (message.includes("no usable data rows")) setError(t("noDataRowsError"));
      else if (message.includes("needs a header row")) setError(t("headerError"));
      else if (message.startsWith("Could not parse CSV")) setError(t("csvParseError"));
      else if (message.includes("no readable worksheets")) setError(t("worksheetError"));
      else setError(message);
    } finally {
      setInventoryBusy(false);
    }
  }

  async function connectTelegram(event) {
    event.preventDefault();
    setTelegramBusy(true);
    setTelegramError("");
    setTelegramSuccess("");
    try {
      const response = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(telegramEnvironmentTokenConfigured ? {} : { botToken }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || t("telegramFailed"));
      setTelegramConfigured(true);
      setBotToken("");
      setTelegramSuccess(t("telegramConfigured"));
      notify(t("telegramConfigured"));
    } catch (setupError) {
      setTelegramError(setupError.message);
    } finally {
      setTelegramBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={t("settingsTitle")} description={t("settingsSub")} />
      <ErrorMessage>{error}</ErrorMessage><SuccessMessage>{success}</SuccessMessage>
      <div className="dashboard-grid">
        <Card className="section-card">
          <div className="section-heading"><h2><BellRing size={16} /> {t("telegramTitle")}</h2></div>
          <form onSubmit={connectTelegram}>
            <div className="section-body">
              <p className="muted settings-help">{t("telegramDescription")}</p>
              <p><span className={`badge ${telegramConfigured ? "badge-success" : "badge-neutral"}`}>{telegramConfigured ? t("telegramConnected") : t("telegramNotConnected")}</span></p>
              {telegramEnvironmentTokenConfigured ? (
                <>
                  <p className="muted settings-help">{telegramConfigured ? t("telegramEnvironmentConnected") : t("telegramEnvironmentSetup")}</p>
                  {!telegramConfigured && (
                    <>
                      <p className="muted settings-help">{t("telegramSetupHelp")}</p>
                      <ol className="muted settings-help" style={{ paddingLeft: 22 }}>
                        <li>{t("telegramStepOne")}</li>
                        <li>{t("telegramStepTwo")}</li>
                        <li>{t("telegramStepThree")}</li>
                        <li>{t("telegramStepFour")}</li>
                      </ol>
                    </>
                  )}
                </>
              ) : (
                <>
                  <p className="muted settings-help">{t("telegramSetupHelp")}</p>
                  <ol className="muted settings-help" style={{ paddingLeft: 22 }}>
                    <li>{t("telegramStepOne")}</li>
                    <li>{t("telegramStepTwo")}</li>
                    <li>{t("telegramStepThree")}</li>
                    <li>{t("telegramStepFour")}</li>
                  </ol>
                  <label className="field">{t("telegramBotToken")}<input type="password" autoComplete="new-password" value={botToken} onChange={(event) => setBotToken(event.target.value)} required /></label>
                </>
              )}
              <div className="message message-info">{t("telegramRefreshNote")}</div>
              <p className="muted settings-help">{t("telegramStockFormula")}</p>
              <ErrorMessage>{telegramError}</ErrorMessage><SuccessMessage>{telegramSuccess}</SuccessMessage>
              <Button type="submit" disabled={telegramBusy || (!telegramEnvironmentTokenConfigured && !botToken.trim())}>
                {telegramBusy ? <LoaderCircle className="spin" size={15} /> : <BellRing size={15} />}
                {telegramBusy ? t("catalog.saving") : t("telegramConnect")}
              </Button>
            </div>
          </form>
        </Card>
        <Card className="section-card">
          <div className="section-heading"><h2>{t("aiMarketplaceTitle")}</h2></div>
          <form onSubmit={saveMarketplaceSettings}>
            <div className="section-body">
              <p className="muted settings-help">{t("aiMarketplaceHelp")}</p>
              <label className="field">{t("marketplaceSearchLabel")}
                <div className="marketplace-search-row">
                  <input
                    type="search"
                    value={marketplaceSearch}
                    onChange={(event) => setMarketplaceSearch(event.target.value)}
                    placeholder={t("marketplaceSearchPlaceholder")}
                    aria-label={t("marketplaceSearchLabel")}
                  />
                  <Button type="button" variant="secondary" onClick={addCustomMarketplace} disabled={!marketplaceSearch.trim()}>{t("marketplaceAddCustom")}</Button>
                </div>
              </label>
              <p className="muted settings-help">{t("marketplaceTop15Help")}</p>
              {filteredMarketplaces.length ? (
                <div className="marketplace-options">
                  {filteredMarketplaces.map((marketplace) => (
                    <label className="marketplace-option" key={marketplace}>
                      <input type="checkbox" checked={draftMarketplaces.includes(marketplace)} onChange={(event) => toggleMarketplace(marketplace, event.target.checked)} />
                      <span>{marketplace}</span>
                    </label>
                  ))}
                </div>
              ) : <p className="muted settings-help">{t("marketplaceNoMatch")}</p>}
              {draftMarketplaces.length > 0 && <div className="selected-marketplaces"><strong>{t("marketplaceSelected")} ({draftMarketplaces.length})</strong><div className="marketplace-options">{draftMarketplaces.map((name) => <label className="marketplace-option" key={name}><input type="checkbox" checked onChange={() => toggleMarketplace(name, false)} /><span>{name}</span></label>)}</div></div>}
              <p className="muted settings-help">{t("aiMarketplaceAll")}</p>
              <ErrorMessage>{marketplaceError}</ErrorMessage>
              <SuccessMessage>{marketplaceSuccess}</SuccessMessage>
              <Button type="submit" disabled={marketplaceBusy}>
                {marketplaceBusy ? <LoaderCircle className="spin" size={15} /> : null}
                {marketplaceBusy ? t("catalog.saving") : t("aiMarketplaceSave")}
              </Button>
            </div>
          </form>
        </Card>
        <Card className="section-card">
          <div className="section-heading"><h2>{t("profile")}</h2></div>
          <div className="settings-list">
            <div>{t("profile")}</div><div>{t("user")}</div>
            <div>{t("authLabel")}</div><div>{t("authValue")}</div>
            <div>{t("localStorage")}</div><div>{t("storageValue")}</div>
            <div>{t("records")}</div><div>{imports.length} {t("uploads").toLowerCase()}</div>
          </div>
        </Card>
        <Card className="section-card">
          <div className="section-heading"><h2>{t("inventorySource")}</h2></div>
          <form onSubmit={replaceInventory}>
            <div className="section-body">
              <p className="muted" style={{ fontSize: 12, lineHeight: 1.65 }}>{t("inventorySourceHelp")}</p>
              <p className="muted" style={{ fontSize: 12 }}>
                {t("inventorySourceCurrent")}: <strong>{activeInventory?.fileName || t("inventorySourceNone")}</strong>
              </p>
              <label className="field">{t("fileLabel")}
                <div className="upload-drop">
                  <FileSpreadsheet size={22} />
                  <strong>{inventoryFile ? inventoryFile.name : t("dropFile")}</strong>
                  <p>{t("fileRestrictions")}</p>
                  <input
                    ref={inventoryFileInput}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={(event) => {
                      setInventoryFile(event.target.files?.[0] ?? null);
                      setError("");
                      setSuccess("");
                    }}
                    aria-label={t("fileLabel")}
                  />
                </div>
              </label>
              <Button type="submit" disabled={inventoryBusy || !inventoryFile}>
                {inventoryBusy ? <LoaderCircle className="spin" size={15} /> : <FileUp size={15} />}
                {inventoryBusy ? t("inventorySourceReplacing") : t("inventorySourceReplace")}
              </Button>
            </div>
          </form>
        </Card>
        <Card className="section-card">
          <div className="section-heading"><h2>{t("dataManagement")}</h2></div>
          <div className="section-body">
            <p className="muted" style={{ fontSize: 12, lineHeight: 1.65 }}>Deleting all imports removes their standardized rows and removes them from all analysis screens.</p>
            <Button variant="danger" onClick={deleteData} disabled={!imports.length}>{t("deleteAll")}</Button>
            <div className="message message-error" style={{ marginTop: 16 }}>{t("securityNote")}</div>
          </div>
        </Card>
      </div>
    </>
  );
}
