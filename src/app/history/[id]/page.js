"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Download, Save, Search } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, EmptyState, ErrorMessage, PageHeader, formatDate } from "@/components/ui";
import { makeCsv } from "@/lib/data";
import { translateField, translateReport } from "@/lib/translations";

const numericFields = new Set(["quantity", "unitPrice", "amount", "fee", "refund", "discountPercent", "stockQuantity"]);
const nonnegativeFields = new Set(["quantity", "unitPrice", "discountPercent", "stockQuantity"]);
const emptyRows = [];
const pageSize = 20;

export default function ImportCorrectionPage() {
  const { id } = useParams();
  const router = useRouter();
  const { imports, t, language, save, notify } = useApp();
  const item = imports.find((entry) => entry.id === id);
  const [draftRows, setDraftRows] = useState(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const rows = draftRows ?? item?.rows ?? emptyRows;
  const fields = Object.keys(rows[0] ?? {}).filter((key) => !["original", "additional"].includes(key));
  const fieldLabel = (field) => {
    const translated = translateField(t, field);
    return translated === `fields.${field}` ? t(field) : translated;
  };
  const matchingIndexes = useMemo(() => {
    const query = search.trim().toLowerCase();
    const sourceRows = draftRows ?? item?.rows ?? emptyRows;
    const sourceFields = Object.keys(sourceRows[0] ?? {}).filter((key) => !["original", "additional"].includes(key));
    return sourceRows.flatMap((row, index) => !query || sourceFields.some((field) => String(row[field] ?? "").toLowerCase().includes(query)) ? [index] : []);
  }, [draftRows, item?.rows, search]);
  const pageIndexes = matchingIndexes.slice(page * pageSize, (page + 1) * pageSize);

  if (!item) {
    return <Card><EmptyState title={t("importNotFound")} description="" action={<Link className="text-link" href="/history">{t("historyTitle")}</Link>} /></Card>;
  }

  function updateCell(rowIndex, field, rawValue) {
    const nextRows = [...rows];
    nextRows[rowIndex] = { ...rows[rowIndex], [field]: rawValue };
    setDraftRows(nextRows);
    setError("");
  }

  async function saveCorrections() {
    setSaving(true);
    setError("");
    try {
      const committedRows = rows.map((row) => {
        const next = { ...row };
        for (const field of numericFields) {
          if (!(field in next)) continue;
          const raw = String(next[field] ?? "").trim();
          if (!raw) {
            next[field] = null;
            continue;
          }
          const value = Number(raw);
          if (!Number.isFinite(value) || (nonnegativeFields.has(field) && value < 0)
            || (["quantity", "stockQuantity"].includes(field) && !Number.isInteger(value))) {
            throw new Error(t("invalidCorrectedValue"));
          }
          next[field] = value;
        }
        return next;
      });
      await save(imports.map((entry) => entry.id === item.id ? { ...entry, rows: committedRows } : entry));
      setDraftRows(null);
      notify(t("correctionsSaved"));
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  function downloadCorrectedCsv() {
    const exportRows = rows.map(({ original, additional = {}, ...row }) => ({ ...row, ...additional }));
    const csv = makeCsv(exportRows);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `${item.fileName.replace(/\.[^.]+$/, "")}-corrected.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <>
      <PageHeader
        title={t("correctImportTitle")}
        description={`${item.fileName} · ${translateReport(t, item.reportType)} · ${formatDate(item.importedAt, language)}`}
        actions={
          <>
            <Button variant="secondary" onClick={downloadCorrectedCsv}><Download size={15} />{t("downloadCorrected")}</Button>
            <Button variant="secondary" onClick={() => router.push("/history")}>{t("cancel")}</Button>
            <Button onClick={saveCorrections} disabled={saving || !draftRows}><Save size={15} />{saving ? t("loading") : t("saveCorrections")}</Button>
          </>
        }
      />
      <div className="info-box correction-info">
        <Badge tone={item.isActive === false ? "neutral" : "success"}>{item.isActive === false ? t("archived") : t("currentlyUsed")}</Badge>
        <span>{t("correctionHelp")}</span>
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      <Card className="section-card correction-card">
        <div className="toolbar">
          <label className="field search-field"><Search size={15} /><span className="sr-only">{t("search")}</span><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder={t("searchRows")} /></label>
          <span className="correction-count">{matchingIndexes.length} / {rows.length} {t("records").toLowerCase()}</span>
          <Button variant="secondary" onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={page === 0}>{t("previous")}</Button>
          <span>{matchingIndexes.length ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, matchingIndexes.length)}` : "0"} / {matchingIndexes.length}</span>
          <Button variant="secondary" onClick={() => setPage((current) => current + 1)} disabled={(page + 1) * pageSize >= matchingIndexes.length}>{t("next")}</Button>
        </div>
        {!rows.length ? <EmptyState title={t("noRows")} description="" /> : (
          <div className="data-table-wrap correction-table-wrap">
            <table className="data-table correction-table">
              <thead><tr><th>{t("row")}</th>{fields.map((field) => <th key={field}>{fieldLabel(field)}</th>)}</tr></thead>
              <tbody>
                {pageIndexes.map((rowIndex) => <tr key={rowIndex}>
                  <td>{rowIndex + 1}</td>
                  {fields.map((field) => {
                    const value = rows[rowIndex][field];
                    const inputType = field === "date" ? "date" : numericFields.has(field) ? "number" : "text";
                    const inputValue = field === "date" ? String(value ?? "").slice(0, 10) : value ?? "";
                    return <td key={field}><input
                      type={inputType}
                      step={numericFields.has(field) && !["quantity", "stockQuantity"].includes(field) ? "any" : "1"}
                      min={nonnegativeFields.has(field) ? "0" : undefined}
                      value={inputValue}
                      aria-label={`${t("row")} ${rowIndex + 1}: ${fieldLabel(field)}`}
                      onChange={(event) => updateCell(rowIndex, field, event.target.value)}
                    /></td>;
                  })}
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
