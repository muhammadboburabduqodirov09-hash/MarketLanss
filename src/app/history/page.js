"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, Search, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, EmptyState, ErrorMessage, PageHeader, formatDate } from "@/components/ui";
import { reportLabels } from "@/lib/data";
import { getImportDateRange } from "@/lib/imports";
import { translateReport } from "@/lib/translations";
import { warningText } from "@/lib/warnings";

export default function HistoryPage() {
  const { imports, t, language, save } = useApp();
  const [query, setQuery] = useState("");
  const [reportType, setReportType] = useState("all");
  const [bucket, setBucket] = useState("active");
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const rows = [...imports].sort((a, b) => b.importedAt.localeCompare(a.importedAt)).filter((item) =>
    (bucket === "archived" ? item.isActive === false : item.isActive !== false)
    && item.fileName.toLowerCase().includes(query.toLowerCase())
    && (reportType === "all" || item.reportType === reportType),
  );

  async function remove(item) {
    if (!window.confirm(t("deleteConfirm"))) return;
    try {
      setError("");
      await save(imports.filter((entry) => entry.id !== item.id));
      if (selected === item.id) setSelected(null);
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  async function setImportActive(item, isActive) {
    try {
      setError("");
      await save(imports.map((entry) => entry.id === item.id ? { ...entry, isActive } : entry));
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  return (
    <>
      <PageHeader title={t("historyTitle")} description={t("historySub")} />
      <ErrorMessage>{error}</ErrorMessage>
      <div className="info-box">{t("historyCoverageHelp")}</div>
      <Card className="section-card">
        <div className="history-tabs" role="tablist" aria-label={t("historyGroups")}>
          <button type="button" role="tab" aria-selected={bucket === "active"} className={bucket === "active" ? "history-tab-active" : ""} onClick={() => { setBucket("active"); setSelected(null); }}>
            {t("currentlyUsed")} <span>{imports.filter((item) => item.isActive !== false).length}</span>
          </button>
          <button type="button" role="tab" aria-selected={bucket === "archived"} className={bucket === "archived" ? "history-tab-active" : ""} onClick={() => { setBucket("archived"); setSelected(null); }}>
            {t("previousFiles")} <span>{imports.filter((item) => item.isActive === false).length}</span>
          </button>
        </div>
        <div className="toolbar">
          <label className="field search-field"><Search size={15} /><span className="sr-only">{t("search")}</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("search")} /></label>
          <label className="field">{t("reportType")}<select value={reportType} onChange={(event) => setReportType(event.target.value)}><option value="all">{t("all")}</option>{Object.entries(reportLabels).map(([value]) => <option value={value} key={value}>{translateReport(t, value)}</option>)}</select></label>
        </div>
        {!rows.length ? <EmptyState title={imports.length ? t("noRows") : t("noImports")} description="" /> : <div className="data-table-wrap"><table className="data-table">
          <thead><tr><th>{t("file")}</th><th>{t("reportType")}</th><th>{t("date")}</th><th>{t("dataCoverage")}</th><th>{t("records")}</th><th>{t("status")}</th><th>{t("warnings")}</th><th>{t("actions")}</th></tr></thead>
          <tbody>{rows.map((item) => {
            const range = getImportDateRange(item);
            return <tr key={item.id}>
              <td className="table-primary">{item.fileName}</td><td>{translateReport(t, item.reportType)}</td><td>{formatDate(item.importedAt, language)}</td>
              <td>{range ? range.start === range.end ? range.start : `${range.start} – ${range.end}` : t("coverageUnavailable")}</td>
              <td>{item.rows.length.toLocaleString()}</td>
              <td><Badge tone={item.isActive === false ? "neutral" : item.isDemo ? "blue" : "success"}>{item.isActive === false ? t("previousFile") : t("currentFile")}</Badge>{item.isDemo && <Badge tone="blue">{t("demo")}</Badge>}</td>
              <td>{item.warnings.length ? <Badge tone="warning">{item.warnings.length} {t("warnings").toLowerCase()}</Badge> : "—"}</td>
              <td><div className="page-actions">
                <Link className="text-link" href={`/history/${encodeURIComponent(item.id)}`}>{t("correctFile")}</Link>
                <button className="text-link" onClick={() => setSelected(selected === item.id ? null : item.id)}>{selected === item.id ? t("close") : t("details")}</button>
                <Button variant="secondary" className="icon-only-button" onClick={() => setImportActive(item, item.isActive === false)} aria-label={`${item.isActive === false ? t("restoreImport") : t("archiveImport")} ${item.fileName}`}>
                  {item.isActive === false ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                </Button>
                <Button variant="danger" className="icon-only-button" onClick={() => remove(item)} aria-label={`${t("delete")} ${item.fileName}`}><Trash2 size={14} /></Button>
              </div></td>
            </tr>;
          })}</tbody>
        </table></div>}
        {selected && imports.some((item) => item.id === selected) && (() => {
          const item = imports.find((entry) => entry.id === selected);
          return <div className="detail-panel"><h3>{item.fileName}</h3>
            <p>{t("reportType")}: {translateReport(t, item.reportType)} · {item.rows.length} {t("records").toLowerCase()}</p>
            <p>{t("date")}: {formatDate(item.importedAt, language)}</p>
            {(() => {
              const range = getImportDateRange(item);
              return <p>{t("dataCoverage")}: {range ? `${range.start} – ${range.end}` : t("coverageUnavailable")}</p>;
            })()}
            {item.warnings.map((warning, index) => <p key={index}>{t("warnings")}: {warningText(warning, t)}</p>)}
            <p>{t("sourceRowsRetained")}</p>
            {item.rows[0]?.original && <pre className="original-row">{JSON.stringify(item.rows[0].original, null, 2)}</pre>}
          </div>;
        })()}
      </Card>
    </>
  );
}
