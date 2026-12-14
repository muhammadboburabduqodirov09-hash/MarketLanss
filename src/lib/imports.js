export function getActiveImports(imports) {
  return imports.filter((item) => item.isActive !== false);
}

const normalizeHeader = (value) =>
  String(value ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

export const IMPORT_MAPPING_PROFILES_KEY = "marketplace-import-mapping-profiles-v1";

export function mappingHeadersSignature(headers) {
  return JSON.stringify(headers.map(normalizeHeader).sort());
}

export function createImportMappingProfile(reportType, headers, mappings) {
  return {
    reportType,
    headersSignature: mappingHeadersSignature(headers),
    mappings: Object.fromEntries(
      headers.map((header) => [normalizeHeader(header), mappings[header] || ""]),
    ),
  };
}

export function applyImportMappingProfile(profile, reportType, headers, detectedMappings, validFields) {
  if (
    !profile ||
    profile.reportType !== reportType ||
    profile.headersSignature !== mappingHeadersSignature(headers) ||
    !profile.mappings ||
    typeof profile.mappings !== "object"
  ) {
    return { mappings: detectedMappings, applied: false };
  }

  const allowedFields = new Set(validFields);
  const usedFields = new Set();
  const mappings = Object.fromEntries(headers.map((header) => {
    const field = profile.mappings[normalizeHeader(header)];
    if (typeof field !== "string" || (field && !allowedFields.has(field)) || usedFields.has(field)) {
      return [header, ""];
    }
    if (field) usedFields.add(field);
    return [header, field];
  }));
  return { mappings, applied: true };
}

export function readImportMappingProfile(reportType, headers, storage = globalThis.localStorage) {
  const serialized = storage.getItem(IMPORT_MAPPING_PROFILES_KEY);
  if (!serialized) return null;
  const profiles = JSON.parse(serialized);
  if (!Array.isArray(profiles)) throw new Error("Saved import mapping profiles are invalid.");
  return profiles.find((profile) =>
    profile?.reportType === reportType &&
    profile?.headersSignature === mappingHeadersSignature(headers),
  ) || null;
}

export function saveImportMappingProfile(profile, storage = globalThis.localStorage) {
  const serialized = storage.getItem(IMPORT_MAPPING_PROFILES_KEY);
  const profiles = serialized ? JSON.parse(serialized) : [];
  if (!Array.isArray(profiles)) throw new Error("Saved import mapping profiles are invalid.");
  const nextProfiles = profiles.filter((current) =>
    current?.reportType !== profile.reportType ||
    current?.headersSignature !== profile.headersSignature,
  );
  nextProfiles.push(profile);
  storage.setItem(IMPORT_MAPPING_PROFILES_KEY, JSON.stringify(nextProfiles));
}

export function getImportDateRange(item) {
  const dates = (item.rows || [])
    .map((row) => row.date)
    .filter((date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
  return dates.length ? { start: dates[0], end: dates.at(-1) } : null;
}

export function findOverlappingImports(imports, candidate) {
  const candidateRange = getImportDateRange(candidate);
  const normalizedName = String(candidate.fileName || "").trim().toLowerCase();
  const hasStock = (item) => (item.rows || []).some((row) => Number.isFinite(row.stockQuantity));
  const isInventorySnapshot = candidate.reportType === "products" && hasStock(candidate);
  return getActiveImports(imports).filter((item) => {
    if (item.reportType !== candidate.reportType) return false;
    if (isInventorySnapshot && hasStock(item)) return true;

    const existingRange = getImportDateRange(item);
    if (candidateRange && existingRange) {
      return candidateRange.start <= existingRange.end && existingRange.start <= candidateRange.end;
    }

    return normalizedName && normalizedName === String(item.fileName || "").trim().toLowerCase();
  });
}

export async function fingerprintRows(rows, cryptoProvider = globalThis.crypto) {
  if (!cryptoProvider?.subtle) return null;
  const stableRows = rows.map((row) =>
    Object.fromEntries(Object.keys(row).sort().map((key) => [key, row[key]])),
  );
  const input = new TextEncoder().encode(JSON.stringify(stableRows));
  const digest = await cryptoProvider.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function getReportFreshness(imports) {
  const latestByType = new Map();
  getActiveImports(imports).forEach((item) => {
    const range = getImportDateRange(item);
    if (!range) return;
    const current = latestByType.get(item.reportType);
    if (!current || range.end > current.latestDate || (
      range.end === current.latestDate && item.importedAt > current.importedAt
    )) {
      latestByType.set(item.reportType, {
        reportType: item.reportType,
        latestDate: range.end,
        fileName: item.fileName,
        importedAt: item.importedAt,
      });
    }
  });

  const latestDate = [...latestByType.values()].reduce(
    (latest, report) => report.latestDate > latest ? report.latestDate : latest,
    "",
  );
  const behind = [...latestByType.values()]
    .filter((report) => report.latestDate < latestDate)
    .sort((first, second) => first.latestDate.localeCompare(second.latestDate));
  return { latestDate, behind };
}
