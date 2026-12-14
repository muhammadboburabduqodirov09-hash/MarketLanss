import Papa from "papaparse";
import * as XLSX from "@e965/xlsx";

export const reportTypes = [
  "orders",
  "payments",
  "returns",
  "products",
  "feedback",
];

export const reportLabels = {
  orders: "Orders",
  payments: "Payments / settlement",
  returns: "Returns",
  products: "Products / inventory",
  feedback: "Customer feedback",
};

export const fields = {
  product: "Product name",
  sku: "SKU",
  orderId: "Order ID",
  returnId: "Return ID",
  quantity: "Quantity",
  unitPrice: "Unit price",
  amount: "Amount",
  fee: "Fee",
  transactionType: "Transaction type",
  date: "Date",
  returnReason: "Return reason",
  customerFeedback: "Full customer feedback",
  status: "Return status",
  customerName: "Customer name",
  customerId: "Customer ID",
  customerPhone: "Customer phone",
  customerEmail: "Customer email",
  customerTelegram: "Customer Telegram",
  marketplace: "Marketplace",
  marketplaceConversationUrl: "Marketplace conversation URL",
  marketplaceAccountUrl: "Marketplace account URL",
  stockQuantity: "Current stock",
  description: "Product description",
  discountPercent: "Discount percentage",
  promotion: "Promotion",
  refund: "Refund amount",
  comment: "Customer comment",
};

const aliases = {
  product: ["product", "productname", "itemtitle", "title", "itemname", "name"],
  sku: ["sku", "sellersku", "productsku", "itemid", "productid"],
  orderId: ["orderid", "ordernumber", "transactionid", "referenceid", "order", "orderno", "marketplaceorderid"],
  returnId: ["returnid", "returnnumber", "returnreference", "returnref", "rmanumber", "rma"],
  quantity: ["quantity", "qty", "units", "count"],
  unitPrice: ["unitprice", "price", "itemprice", "sellingprice", "priceperunit"],
  amount: ["amount", "total", "payout", "paymentamount", "transactionamount", "gross"],
  fee: ["fee", "fees", "commission", "marketplacefee"],
  transactionType: ["transactiontype", "type", "category", "transaction", "event"],
  date: ["date", "orderdate", "transactiondate", "createdat", "returndate", "requestdate"],
  returnReason: ["returnreason", "reason", "refundreason", "complaint", "returncomment", "reasonforreturn", "returncause", "reasonreturned", "returnreasontext"],
  customerFeedback: ["customerfeedback", "customerexplanation", "customerresponse", "customerreason", "returnexplanation", "fullfeedback", "customerfeedbacktext", "customerfeedbackmessage"],
  status: ["status", "returnstatus", "refundstatus", "resolutionstatus"],
  customerName: ["customername", "buyername", "recipientname"],
  customerId: ["customerid", "buyerid", "clientid"],
  customerPhone: ["customerphone", "phone", "phonenumber", "buyerphone", "telephone"],
  customerEmail: ["customeremail", "email", "emailaddress", "buyeremail"],
  customerTelegram: ["customertelegram", "telegram", "telegramusername", "telegramhandle"],
  marketplace: ["marketplace", "platform", "channel", "marketplacename"],
  marketplaceConversationUrl: ["marketplaceconversationurl", "conversationurl", "conversationlink", "chaturl", "messagelink", "returnconversationurl"],
  marketplaceAccountUrl: ["marketplaceaccounturl", "customeraccounturl", "buyerprofileurl", "accounturl"],
  stockQuantity: ["stock", "stockquantity", "currentstock", "inventory", "inventoryquantity", "inventorylevel", "availablestock", "availablequantity", "availableunits", "stockonhand", "stocklevel", "quantityinstock", "onhand"],
  description: ["description", "productdescription", "details", "productdetails"],
  discountPercent: ["discount", "discountpercent", "discountpercentage", "salepercent"],
  promotion: ["promotion", "promotionname", "promotionlabel", "offer", "deal"],
  refund: ["refund", "refundamount", "refundedamount"],
  comment: ["comment", "feedback", "customercomment", "review", "message"],
};

const normalizeHeader = (value) =>
  String(value ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

export function recognizeColumns(headers) {
  return headers.map((header) => {
    const normalized = normalizeHeader(header);
    const matches = Object.entries(aliases).filter(([, values]) =>
      values.some((value) => normalizeHeader(value) === normalized),
    );
    const field = matches.length === 1 ? matches[0][0] : "";
    const ambiguous = normalized === "amount" || normalized === "total";
    return {
      header,
      field: ambiguous ? "" : field,
      confidence: ambiguous ? "low" : field ? "high" : "low",
    };
  });
}

export function inferReportTypeFromFileName(fileName) {
  const name = String(fileName ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/products?|inventory|stock|catalog/.test(name)) return "products";
  if (/payments?|settlement|transactions?/.test(name)) return "payments";
  if (/returns?|refunds?/.test(name)) return "returns";
  if (/feedback|reviews?/.test(name)) return "feedback";
  if (/orders?/.test(name)) return "orders";
  return null;
}

export function inferReportTypeFromHeaders(headers) {
  const mappedFields = new Set(recognizeColumns(headers).map(({ field }) => field).filter(Boolean));
  const hasProduct = mappedFields.has("product") || mappedFields.has("sku");
  if (mappedFields.has("returnId") || mappedFields.has("returnReason") || mappedFields.has("customerFeedback")) {
    return "returns";
  }
  if (mappedFields.has("orderId") && (
    mappedFields.has("transactionType") || mappedFields.has("fee") || mappedFields.has("refund")
  )) {
    return "payments";
  }
  if (hasProduct && mappedFields.has("stockQuantity")) return "products";
  if (mappedFields.has("orderId") && (
    mappedFields.has("amount") || mappedFields.has("unitPrice") || mappedFields.has("quantity")
  )) {
    return "orders";
  }
  if (mappedFields.has("comment")) return "feedback";
  if (hasProduct && (
    mappedFields.has("unitPrice") || mappedFields.has("description") ||
    mappedFields.has("discountPercent") || mappedFields.has("promotion")
  )) {
    return "products";
  }
  return null;
}

export async function parseUpload(file) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!["csv", "xlsx", "xls"].includes(extension)) {
    throw new Error("Choose a CSV, XLSX, or XLS file.");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("Files must be 10 MB or smaller.");
  let rows;
  let parseWarnings = [];
  if (extension === "csv") {
    const text = await file.text();
    const result = Papa.parse(text.replace(/^\uFEFF/, ""), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (header) => header.trim(),
    });
    if (result.errors.length) {
      const fatal = result.errors.find((error) => error.type === "Quotes" || error.type === "Delimiter");
      if (fatal) throw new Error(`Could not parse CSV: ${fatal.message}`);
      parseWarnings = result.errors.slice(0, 100).map((error) => `Row ${error.row + 1}: ${error.message}`);
    }
    rows = result.data;
  } else {
    const workbook = XLSX.read(await file.arrayBuffer(), { cellDates: true, cellFormula: false });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!firstSheet) throw new Error("The workbook has no readable worksheets.");
    rows = XLSX.utils.sheet_to_json(firstSheet, { defval: "", raw: false });
  }
  const data = rows.filter((row) => Object.values(row).some((value) => String(value ?? "").trim()));
  if (!data.length) throw new Error("The file has no usable data rows.");
  if (data.length > 100000) throw new Error("Files may contain at most 100,000 data rows.");
  const headers = Object.keys(data[0]);
  if (!headers.length || headers.every((header) => !header.trim())) {
    throw new Error("The file needs a header row.");
  }
  return { headers, rows: data, parseWarnings };
}

export function normalizeNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || String(value).trim() === "") return null;

  let text = String(value).trim().replace(/\u2212/g, "-").replace(/[^\d,\.\-+()eE\s]/g, "");
  text = text.replace(/\s+/g, "");
  const negativeParentheses = text.startsWith("(") && text.endsWith(")");
  text = text.replace(/[()]/g, "");
  if (!text) return null;

  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");
  let normalized;
  if (comma >= 0 && dot >= 0) {
    normalized = comma > dot
      ? text.replace(/\./g, "").replace(",", ".").replace(/,/g, "")
      : text.replace(/,/g, "");
  } else if (comma >= 0) {
    const parts = text.split(",");
    normalized = parts.length === 2 && parts[1].length <= 2
      ? `${parts[0].replace(/\./g, "")}.${parts[1]}`
      : text.replace(/,/g, "");
  } else if (dot >= 0) {
    const parts = text.split(".");
    normalized = parts.length === 2 && parts[1].length === 3
      ? parts[0] + parts[1]
      : text;
  } else {
    normalized = text;
  }

  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return null;
  const result = Number(normalized);
  if (!Number.isFinite(result)) return null;
  return negativeParentheses ? -Math.abs(result) : result;
}

export function detectNumberFormat(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (text.includes(",") && text.includes(".")) return text.lastIndexOf(",") > text.lastIndexOf(".") ? "1.234,56" : "1,234.56";
  if (text.includes(",")) {
    const fraction = text.split(",").at(-1);
    return /^[0-9]{1,2}$/.test(fraction) ? "1.234,56" : "1,234";
  }
  if (text.includes(".")) {
    const fraction = text.split(".").at(-1);
    return /^[0-9]{3}$/.test(fraction) ? "1.234 or 1.234" : "1.234";
  }
  return "integer";
}

export function normalizeDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  if (value === null || value === undefined || String(value).trim() === "") return "";

  const source = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(source)) {
    const [year, month, day] = source.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
      ? source : "";
  }
  if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(source)) {
    const parsed = new Date(source);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
  }
  const yearFirstSlashMatch = source.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (yearFirstSlashMatch) {
    const [, year, month, day] = yearFirstSlashMatch;
    return `${year}-${String(Number(month)).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
  }

  const monthNames = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const monthNameMatch = source.match(/^([a-zA-Z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (monthNameMatch) {
    const month = monthNames[monthNameMatch[1].slice(0, 3).toLowerCase()];
    if (month) return `${monthNameMatch[3]}-${String(month).padStart(2, "0")}-${String(monthNameMatch[2]).padStart(2, "0")}`;
  }

  const slashMatch = source.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/);
  if (slashMatch) {
    const [, first, second, rawYear] = slashMatch;
    const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
    const firstNumber = Number(first);
    const secondNumber = Number(second);
    const month = firstNumber > 12 ? secondNumber : firstNumber;
    const day = firstNumber > 12 ? firstNumber : secondNumber;
    const date = new Date(Date.UTC(Number(year), month - 1, day));
    if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const parsed = new Date(source);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function normalizeTransactionType(value) {
  const text = String(value ?? "").toLowerCase();
  if (/refund|return/.test(text)) return "refund";
  if (/fee|commission/.test(text)) return "fee";
  if (/adjust/.test(text)) return "adjustment";
  return "payment";
}

export function mapRows(rows, mappings) {
  return rows.map((row) => {
    const result = { additional: {} };
    for (const [header, field] of Object.entries(mappings)) {
      if (!field) {
        if (row[header] !== "" && row[header] !== null && row[header] !== undefined) result.additional[header] = row[header];
        continue;
      }
      const value = row[header];
      if (["quantity", "unitPrice", "amount", "fee", "refund", "discountPercent"].includes(field)) result[field] = normalizeNumber(value);
      else if (field === "stockQuantity") result[field] = normalizeNumber(value);
      else if (field === "date") result.date = normalizeDate(value);
      else if (["returnReason", "customerFeedback", "comment", "description", "promotion"].includes(field)) result[field] = value === null || value === undefined ? "" : String(value);
      else result[field] = value === null || value === undefined ? "" : String(value).trim();
    }
    if (result.transactionType) result.transactionType = normalizeTransactionType(result.transactionType);
    if (result.transactionType === "fee" && result.amount > 0) result.amount *= -1;
    if (result.transactionType === "refund" && result.amount > 0) result.amount *= -1;
    if (result.fee > 0) result.fee *= -1;
    if (result.refund > 0) result.refund *= -1;
    return result;
  });
}

export function createInventoryImport({ fileName, headers, rows, parseWarnings = [] }) {
  const mappings = Object.fromEntries(
    recognizeColumns(headers).map(({ header, field }) => [header, field]),
  );
  const mappedFields = Object.values(mappings);
  if ((!mappedFields.includes("product") && !mappedFields.includes("sku")) || !mappedFields.includes("stockQuantity")) {
    throw new Error("INVENTORY_COLUMNS");
  }

  const mappedRows = mapRows(rows, mappings);
  if (mappedRows.some((row) =>
    (!row.product && !row.sku) ||
    !Number.isSafeInteger(row.stockQuantity) ||
    row.stockQuantity < 0,
  )) {
    throw new Error("INVENTORY_ROWS");
  }

  return {
    id: crypto.randomUUID(),
    fileName,
    reportType: "products",
    importedAt: new Date().toISOString(),
    rows: mappedRows.map((row, index) => ({ ...row, original: rows[index] })),
    warnings: parseWarnings,
    isDemo: false,
    sourceHeaders: headers,
  };
}

export function inspectRows(rows, mappedRows, reportType) {
  const seen = new Set();
  const duplicateIndexes = [];
  mappedRows.forEach((row, index) => {
    const key = JSON.stringify(row);
    if (seen.has(key)) duplicateIndexes.push(index);
    seen.add(key);
  });
  const invalidIndexes = mappedRows.flatMap((row, index) => {
    const missingIdentity = reportType === "returns"
      ? !String(row.orderId ?? "").trim() || ![row.returnReason, row.customerFeedback, row.comment].some((value) => String(value ?? "").trim())
      : (reportType === "orders" || reportType === "payments" ? ["orderId"] : reportType === "products" ? ["product"] : ["comment"])
        .some((field) => !String(row[field] ?? "").trim());
    const missingFinancialValue = reportType === "orders"
      ? (row.amount === null || row.amount === undefined) && (
        row.unitPrice === null || row.unitPrice === undefined || row.quantity === null || row.quantity === undefined
      )
      : reportType === "payments" && (row.amount === null || row.amount === undefined);
    return missingIdentity || missingFinancialValue ? [index] : [];
  });
  const missingValues = mappedRows.reduce((total, row) =>
    total + Object.entries(row).filter(([key, value]) => key !== "additional" && (value === null || value === "")).length, 0,
  );
  const headers = Object.keys(rows[0] ?? {});
  const emptyColumns = headers.filter((header) => rows.every((row) => row[header] === null || row[header] === undefined || String(row[header]).trim() === ""));
  return {
    rowCount: mappedRows.length,
    duplicateIndexes,
    invalidIndexes,
    validCount: mappedRows.length - invalidIndexes.length,
    missingValues,
    emptyColumns,
  };
}

export function analyzeColumnTypes(rows) {
  const headers = Object.keys(rows[0] ?? {});
  return Object.fromEntries(headers.map((header) => {
    const values = rows.map((row) => row[header]).filter((value) => value !== null && value !== undefined && String(value).trim() !== "");
    if (!values.length) return [header, "empty"];
    const recognized = recognizeColumns([header])[0].field;
    if (["product", "sku", "orderId", "transactionType", "returnReason", "customerFeedback", "comment", "status", "customerName", "customerId", "customerPhone", "customerEmail", "customerTelegram", "marketplace", "marketplaceConversationUrl", "marketplaceAccountUrl", "returnId"].includes(recognized)) return [header, "text"];
    const dates = values.filter((value) => typeof value === "string" && /[-/]|T/.test(value) && Boolean(normalizeDate(value))).length;
    const numeric = values.filter((value) => normalizeNumber(value) !== null).length;
    const type = dates === values.length ? "date" : numeric === values.length ? "number" : (numeric || dates) ? "mixed" : "text";
    return [header, type];
  }));
}

export function calculatePaymentAudit(imports) {
  const orders = imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows);
  const transactions = imports.filter((item) => item.reportType === "payments").flatMap((item) => item.rows);
  const orderMap = new Map();
  for (const order of orders) {
    if (!order.orderId) continue;
    const amount = order.amount ?? (
      Number.isFinite(order.unitPrice) && Number.isFinite(order.quantity)
        ? order.unitPrice * order.quantity
        : null
    );
    if (!Number.isFinite(amount)) continue;
    const current = orderMap.get(order.orderId) ?? { orderId: order.orderId, gross: 0, date: order.date };
    current.gross += amount;
    orderMap.set(order.orderId, current);
  }
  const txnMap = new Map();
  const unmatched = [];
  transactions.forEach((txn, index) => {
    if (!txn.orderId || !orderMap.has(txn.orderId)) {
      unmatched.push({ ...txn, amount: txn.amount ?? txn.fee ?? txn.refund, key: `unmatched-${index}` });
      return;
    }
    const type = txn.transactionType || "payment";
    const group = txnMap.get(txn.orderId) ?? { transactions: [], paymentCount: 0, adjustments: 0, actual: 0, paymentTotal: 0 };
    group.transactions.push(txn);
    const transactionAmount = txn.amount ?? (type === "fee" ? txn.fee : type === "refund" ? txn.refund : 0) ?? 0;
    group.actual += transactionAmount;
    if (type === "payment") {
      group.paymentCount += 1;
      group.paymentTotal += txn.amount ?? 0;
      group.adjustments += (txn.fee ?? 0) + (txn.refund ?? 0);
    } else group.adjustments += transactionAmount;
    txnMap.set(txn.orderId, group);
  });
  const rows = [...orderMap.values()].map((order) => {
    const group = txnMap.get(order.orderId);
    const expected = order.gross + (group?.adjustments ?? 0);
    const actual = group?.actual ?? 0;
    const difference = actual - expected;
    let status = "matched";
    if (!group) status = "unmatched";
    else if (group.paymentCount > 1) status = "possible_duplicate";
    else if (Math.abs(difference) > 0.01 && group.paymentTotal > 0 && group.paymentTotal + 0.01 < order.gross) status = "partially_matched";
    else if (Math.abs(difference) > 0.01) status = "unexplained_difference";
    else if (order.date && group.transactions.some((txn) => txn.date && (new Date(`${txn.date}T00:00:00Z`) - new Date(`${order.date}T00:00:00Z`)) / 86400000 > 30)) status = "timing_difference";
    return { ...order, expected, actual, difference, status, transactions: group?.transactions ?? [] };
  });
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  return {
    rows: [...rows, ...unmatched.map((row) => ({
      orderId: row.orderId || "—", gross: 0, expected: 0, actual: row.amount ?? 0,
      difference: row.amount ?? 0, status: "unmatched", transactions: [row],
    }))],
    expectedTotal: sum("expected"),
    actualTotal: sum("actual") + unmatched.reduce((total, row) => total + (row.amount ?? 0), 0),
    differenceTotal: sum("actual") - sum("expected") + unmatched.reduce((total, row) => total + (row.amount ?? 0), 0),
    matchedCount: rows.filter((row) => row.status === "matched").length,
    discrepancyCount: rows.filter((row) => row.status !== "matched").length + unmatched.length,
    orderCount: orderMap.size,
    hasUsableOrders: orderMap.size > 0,
    hasUsablePayments: transactions.some((row) => row.amount !== null && row.amount !== undefined),
  };
}

export function categorizeReturn(text = "") {
  const value = String(text).toLowerCase();
  if (/size|small|large|fit|tight|loose/.test(value)) return "Incorrect size";
  if (/damag|broken|defect|crack/.test(value)) return "Damaged product";
  if (/packag|box|shipping|ship/.test(value)) return "Packaging issue";
  if (/missing|accessor|part/.test(value)) return "Missing accessories";
  if (/descript|photo|picture|not as described/.test(value)) return "Incorrect description";
  if (/wrong|different item/.test(value)) return "Wrong item";
  return text.trim() ? "Other" : "Unknown";
}

export function calculateReturns(imports) {
  const records = imports.filter((item) => item.reportType === "returns").flatMap((item) =>
    item.rows.map((row, rowIndex) => ({ ...row, _importId: item.id, _rowIndex: rowIndex, category: row.category || categorizeReturn(row.returnReason || row.customerFeedback || row.comment) })),
  );
  const orders = imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows);
  const orderIds = new Set(orders.map((row) => row.orderId).filter(Boolean));
  const returnedOrderIds = new Set(records.map((row) => row.orderId).filter((orderId) => orderIds.has(orderId)));
  const feedback = imports.filter((item) => item.reportType === "feedback").flatMap((item) =>
    item.rows.map((row) => ({ ...row, category: categorizeReturn(row.comment) })),
  );
  const productCounts = new Map();
  const categoryCounts = new Map();
  const trendCounts = new Map();
  records.forEach((row) => {
    const product = row.product || row.sku || "Unspecified product";
    productCounts.set(product, (productCounts.get(product) ?? 0) + (row.quantity ?? 1));
    categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + 1);
    if (row.date) {
      const month = row.date.slice(0, 7);
      trendCounts.set(month, (trendCounts.get(month) ?? 0) + 1);
    }
  });
  return {
    records,
    totalReturns: records.reduce((total, row) => total + (row.quantity ?? 1), 0),
    returnRate: orderIds.size ? returnedOrderIds.size / orderIds.size : null,
    orderCount: orderIds.size,
    returnedOrderCount: returnedOrderIds.size,
    productCounts: [...productCounts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    categoryCounts: [...categoryCounts].map(([name, value]) => ({ name, value })),
    trendCounts: [...trendCounts].map(([month, returns]) => ({ month, returns })).sort((a, b) => a.month.localeCompare(b.month)),
    feedbackPatterns: [...feedback.reduce((counts, row) => counts.set(row.category, (counts.get(row.category) ?? 0) + 1), new Map())]
      .map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    feedbackCount: feedback.length,
  };
}

export function calculateInventoryInsights(imports, now = new Date(), stockOverrides = []) {
  const products = new Map();
  const productKey = (row) => String(row.sku || row.product || "").trim().toLowerCase();
  const getProduct = (row) => {
    const key = productKey(row);
    if (!key) return null;
    if (!products.has(key)) products.set(key, {
      key,
      name: row.product || key,
      sku: row.sku || "",
      stock: null,
      monthlySales: new Map(),
    });
    const product = products.get(key);
    if (!product.name && row.product) product.name = row.product;
    if (!product.sku && row.sku) product.sku = row.sku;
    return product;
  };

  imports.filter((item) => item.reportType === "products").flatMap((item) => item.rows).forEach((row) => {
    const product = getProduct(row);
    if (product && Number.isFinite(row.stockQuantity)) product.stock = row.stockQuantity;
  });
  imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows).forEach((row) => {
    const product = getProduct(row);
    if (!product || !row.date || !/^\d{4}-\d{2}/.test(row.date)) return;
    const month = row.date.slice(0, 7);
    const units = Number.isFinite(row.quantity) ? row.quantity : 1;
    product.monthlySales.set(month, (product.monthlySales.get(month) ?? 0) + units);
  });

  const overrides = new Map(stockOverrides.map((item) => [item.key, item.stockQuantity]));
  return [...products.values()].map((product) => {
    if (overrides.has(product.key)) product.stock = overrides.get(product.key);
    const months = [...product.monthlySales].sort(([first], [second]) => first.localeCompare(second));
    const latest = months.at(-1);
    const previous = months.at(-2);
    const change = latest && previous
      ? (previous[1] === 0 ? (latest[1] > 0 ? 1 : 0) : (latest[1] - previous[1]) / previous[1])
      : null;
    const latestThreeMonths = months.slice(-3);
    const averageMonthlyDemand = latestThreeMonths.length
      ? latestThreeMonths.reduce((total, [, units]) => total + units, 0) / latestThreeMonths.length
      : null;
    const previousThreeMonths = months.slice(-6, -3);
    const previousAverage = previousThreeMonths.length
      ? previousThreeMonths.reduce((total, [, units]) => total + units, 0) / previousThreeMonths.length
      : null;
    const trendMultiplier = latestThreeMonths.length === 3 && previousThreeMonths.length === 3
      && averageMonthlyDemand > 0 && previousAverage > 0
      ? Math.min(1.5, Math.max(0.75, averageMonthlyDemand / previousAverage))
      : 1;
    const allTimeMonthlyAverage = months.length
      ? months.reduce((total, [, units]) => total + units, 0) / months.length
      : null;
    const targetMonth = String(now.getUTCMonth() + 1).padStart(2, "0");
    const seasonalMonths = months.filter(([month]) => month.slice(5, 7) === targetMonth);
    const hasSeasonalHistory = months.length >= 12 && seasonalMonths.length >= 2 && allTimeMonthlyAverage > 0;
    const seasonalMultiplier = hasSeasonalHistory
      ? Math.min(2, Math.max(0.5,
        seasonalMonths.reduce((total, [, units]) => total + units, 0) / seasonalMonths.length / allTimeMonthlyAverage))
      : 1;
    const forecastMonthlyDemand = averageMonthlyDemand === null
      ? null
      : averageMonthlyDemand * trendMultiplier * seasonalMultiplier;
    const targetStock = forecastMonthlyDemand === null
      ? null
      : Math.ceil(forecastMonthlyDemand * 37 / 30);
    const recommendedReorder = product.stock === null || targetStock === null
      ? null
      : Math.max(0, targetStock - product.stock);
    let recommendation = "No dated order history is available for this product.";
    let tone = "neutral";
    if (recommendedReorder > 0) {
      recommendation = `Current stock (${product.stock}) is below the 37-day demand target (${targetStock} units). Consider restocking ${recommendedReorder} units.`;
      tone = "warning";
    } else if (change !== null && change >= 0.25 && latest[1] >= 2) {
      recommendation = `Sales increased ${Math.round(change * 100)}% in the latest recorded month. Review stock before the next period.`;
      tone = "success";
    } else if (product.stock !== null && targetStock !== null) {
      recommendation = `Current stock (${product.stock}) meets the 37-day demand target (${targetStock} units).`;
    } else if (months.length) {
      recommendation = "Demand history is available; import current inventory to estimate replenishment needs.";
    }
    return {
      ...product,
      latestMonth: latest?.[0] || "",
      latestUnits: latest?.[1] ?? null,
      averageMonthlyDemand,
      forecastMonthlyDemand,
      trendMultiplier,
      seasonalMultiplier,
      hasSeasonalHistory,
      targetStock,
      recommendedReorder,
      monthlySalesHistory: months.slice(-24).map(([month, units]) => ({ month, units })),
      change,
      recommendation,
      tone,
    };
  }).sort((first, second) => {
    const priority = (item) => item.tone === "warning" ? 0 : item.tone === "success" ? 1 : 2;
    return priority(first) - priority(second) || (second.change ?? -Infinity) - (first.change ?? -Infinity);
  });
}

export function calculateProductCatalog(imports, stockOverrides = [], productCosts = [], now = new Date()) {
  if (productCosts instanceof Date) {
    now = productCosts;
    productCosts = [];
  }
  const products = new Map();
  const productKey = (row) => String(row.sku || row.product || "").trim().toLowerCase();
  const getProduct = (row) => {
    const key = productKey(row);
    if (!key) return null;
    if (!products.has(key)) products.set(key, {
      key,
      name: row.product || key,
      sku: row.sku || "",
      unitPrice: null,
      stock: null,
      description: "",
      discountPercent: 0,
      promotion: "",
      sales: { week: 0, month: 0, year: 0 },
    });
    const product = products.get(key);
    if (!product.name && row.product) product.name = row.product;
    if (!product.sku && row.sku) product.sku = row.sku;
    return product;
  };

  imports.filter((item) => item.reportType === "products").flatMap((item) => item.rows).forEach((row) => {
    const product = getProduct(row);
    if (!product) return;
    if (Number.isFinite(row.unitPrice)) product.unitPrice = row.unitPrice;
    if (Number.isFinite(row.stockQuantity)) product.stock = row.stockQuantity;
    if (row.description) product.description = row.description;
    if (Number.isFinite(row.discountPercent) && row.discountPercent >= 0 && row.discountPercent <= 100) {
      product.discountPercent = row.discountPercent;
    }
    if (row.promotion) product.promotion = row.promotion;
  });

  const today = new Date(now).toISOString().slice(0, 10);
  const todayTime = new Date(`${today}T00:00:00Z`).getTime();
  imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows).forEach((row) => {
    const product = getProduct(row);
    if (!product) return;
    if (!Number.isFinite(product.unitPrice) && Number.isFinite(row.unitPrice)) product.unitPrice = row.unitPrice;
    if (!row.date || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return;
    const orderTime = new Date(`${row.date}T00:00:00Z`).getTime();
    if (!Number.isFinite(orderTime) || orderTime > todayTime) return;
    const daysAgo = Math.floor((todayTime - orderTime) / 86400000);
    const units = Number.isFinite(row.quantity) ? Math.max(0, row.quantity) : 1;
    if (daysAgo < 7) product.sales.week += units;
    if (daysAgo < 30) product.sales.month += units;
    if (daysAgo < 365) product.sales.year += units;
  });

  const costsByKey = new Map();
  productCosts.forEach((cost) => {
    if (!cost.key || !/^\d{4}-\d{2}-\d{2}$/.test(cost.effectiveDate || "")) return;
    if (!costsByKey.has(cost.key)) costsByKey.set(cost.key, []);
    costsByKey.get(cost.key).push(cost);
  });
  costsByKey.forEach((records, key) => records.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)));

  const unitCostAt = (key, date) => {
    const records = costsByKey.get(key);
    if (!records?.length) return null;
    let effective = null;
    for (const record of records) {
      if (record.effectiveDate <= (date || today)) effective = record;
    }
    if (!effective) return null;
    const total = [effective.purchaseCost, effective.manufacturingCost, effective.packagingCost, effective.additionalCost]
      .reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
    return total > 0 ? total : null;
  };

  const feesByOrder = new Map();
  const refundsByOrder = new Map();
  imports.filter((item) => item.reportType === "payments").flatMap((item) => item.rows).forEach((row) => {
    if (!row.orderId) return;
    const amount = Number.isFinite(row.amount) ? row.amount : null;
    if (row.transactionType === "fee" || (row.transactionType !== "refund" && Number.isFinite(row.fee))) {
      feesByOrder.set(row.orderId, (feesByOrder.get(row.orderId) ?? 0) + Math.abs(row.fee ?? (amount < 0 ? amount : 0)));
    }
    if (row.transactionType === "refund" || Number.isFinite(row.refund)) {
      refundsByOrder.set(row.orderId, (refundsByOrder.get(row.orderId) ?? 0) + Math.abs(row.refund ?? (amount < 0 ? amount : 0)));
    }
  });

  [...products.values()].forEach((product) => {
    let revenue = 0;
    let cogs = 0;
    let costsAvailable = true;
    let datedUnits = 0;
    let refunds = 0;
    let fees = 0;
    imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows).forEach((row) => {
      if (String(row.sku || row.product || "").trim().toLowerCase() !== product.key) return;
      const units = Number.isFinite(row.quantity) ? Math.max(0, row.quantity) : 1;
      const orderRevenue = row.amount ?? (Number.isFinite(row.unitPrice) ? row.unitPrice * units : null);
      if (Number.isFinite(orderRevenue)) revenue += orderRevenue;
      const unitCost = unitCostAt(product.key, row.date);
      if (Number.isFinite(unitCost)) cogs += unitCost * units;
      else costsAvailable = false;
      datedUnits += units;
      if (row.orderId) {
        refunds += refundsByOrder.get(row.orderId) ?? 0;
        fees += feesByOrder.get(row.orderId) ?? 0;
      }
    });
    const grossProfit = costsAvailable ? revenue - cogs : null;
    const grossMargin = grossProfit !== null && revenue !== 0 ? grossProfit / revenue : null;
    const netProfit = grossProfit !== null ? grossProfit - refunds - fees : null;
    const netMargin = netProfit !== null && revenue !== 0 ? netProfit / revenue : null;
    const latestCost = unitCostAt(product.key, today);
    product.profitability = {
      revenue,
      cogs: costsAvailable ? cogs : null,
      grossProfit,
      grossMargin,
      fees,
      refunds,
      netProfit,
      netMargin,
      unitCost: latestCost,
      costsAvailable,
      datedUnits,
    };
  });

  const overrides = new Map(stockOverrides.map((item) => [item.key, item.stockQuantity]));
  return [...products.values()].map((product) => ({
    ...product,
    stock: overrides.has(product.key) ? overrides.get(product.key) : product.stock,
  })).sort((first, second) => second.sales.year - first.sales.year || first.name.localeCompare(second.name));
}

export function escapeCsv(value) {
  const text = String(value ?? "");
  const safe = typeof value !== "number" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function makeCsv(rows) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return [headers.map(escapeCsv).join(","), ...rows.map((row) => headers.map((key) => escapeCsv(row[key])).join(","))].join("\r\n");
}

// Fractional change between the last two values (0.25 = +25%); null when there is no fair comparison.
export function latestChange(values) {
  if (values.length < 2) return null;
  const [previous, current] = values.slice(-2);
  if (!Number.isFinite(previous) || !Number.isFinite(current) || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

// Change of `key` between the last two rows (sorted "YYYY-MM"); null unless those are consecutive months,
// so a gap or a month that only another report filled never reads as a real month-over-month move.
export function monthOverMonth(rows, key) {
  if (rows.length < 2) return null;
  const [previous, current] = rows.slice(-2);
  const index = (month) => { const [year, monthNumber] = month.split("-").map(Number); return year * 12 + monthNumber; };
  if (index(current.month) - index(previous.month) !== 1) return null;
  return latestChange([previous[key], current[key]]);
}

// Chart buckets per "YYYY-MM" ("Undated" sorts last): only finite revenue, refunds and return records create a month.
export function calculateMonthlyTotals(imports) {
  const months = new Map();
  const getMonth = (date) => {
    const key = /^\d{4}-\d{2}/.test(date || "") ? date.slice(0, 7) : "Undated";
    if (!months.has(key)) months.set(key, { month: key, revenue: 0, refunds: 0, returns: 0 });
    return months.get(key);
  };

  imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows).forEach((row) => {
    const revenue = row.amount ?? (Number.isFinite(row.unitPrice) && Number.isFinite(row.quantity) ? row.unitPrice * row.quantity : null);
    if (Number.isFinite(revenue)) getMonth(row.date).revenue += revenue;
  });
  imports.filter((item) => item.reportType === "payments").flatMap((item) => item.rows).forEach((row) => {
    if (row.transactionType !== "refund" && !Number.isFinite(row.refund)) return;
    const refund = row.refund ?? row.amount;
    if (Number.isFinite(refund)) getMonth(row.date).refunds += Math.abs(refund);
  });
  calculateReturns(imports).records.forEach((row) => { getMonth(row.date).returns += 1; });

  return [...months.values()].sort((first, second) => first.month.localeCompare(second.month));
}

// Dated order rows per month, kept apart from the chart buckets so orders without a price don't add chart points.
export function calculateMonthlyOrders(imports) {
  const counts = new Map();
  imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows).forEach((row) => {
    if (!/^\d{4}-\d{2}/.test(row.date || "")) return;
    const month = row.date.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  });
  return [...counts].map(([month, orders]) => ({ month, orders })).sort((first, second) => first.month.localeCompare(second.month));
}

export function calculateTimeSeries(imports, grouping = "monthly", range = {}) {
  const start = range.start ? `${range.start}T00:00:00Z` : "";
  const end = range.end ? `${range.end}T23:59:59Z` : "";
  const buckets = new Map();
  const orderIds = new Map();

  const bucketKey = (date) => {
    if (!/^\d{4}-\d{2}-\d{2}/.test(date || "")) return null;
    const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return null;
    const year = parsed.getUTCFullYear();
    const month = parsed.getUTCMonth();
    if (grouping === "daily") return { key: date.slice(0, 10), label: date.slice(0, 10) };
    if (grouping === "weekly") {
      const first = new Date(Date.UTC(year, month, parsed.getUTCDate()));
      const monday = new Date(first);
      monday.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
      return { key: monday.toISOString().slice(0, 10), label: monday.toISOString().slice(0, 10) };
    }
    if (grouping === "twoMonths") {
      const startMonth = month - (month % 2);
      return { key: `${year}-${String(startMonth + 1).padStart(2, "0")}`, label: `${year}-${String(startMonth + 1).padStart(2, "0")}` };
    }
    if (grouping === "quarterly") {
      const quarter = Math.floor(month / 3) + 1;
      return { key: `${year}-Q${quarter}`, label: `Q${quarter} ${year}` };
    }
    if (grouping === "sixMonths") {
      const half = month < 6 ? 1 : 2;
      return { key: `${year}-H${half}`, label: `${year}-H${half}` };
    }
    if (grouping === "yearly") return { key: String(year), label: String(year) };
    return { key: `${year}-${String(month + 1).padStart(2, "0")}`, label: `${year}-${String(month + 1).padStart(2, "0")}` };
  };

  const add = (date, revenue, refund, units, orderId, isReturn) => {
    if (!/^\d{4}-\d{2}-\d{2}/.test(date || "")) return;
    if (start && date < start.slice(0, 10)) return;
    if (end && date > end.slice(0, 10)) return;
    const bucket = bucketKey(date);
    if (!bucket) return;
    if (!buckets.has(bucket.key)) buckets.set(bucket.key, { key: bucket.key, label: bucket.label, orders: 0, units: 0, revenue: 0, refunds: 0, returns: 0 });
    const item = buckets.get(bucket.key);
    item.revenue += Number.isFinite(revenue) ? revenue : 0;
    item.refunds += Number.isFinite(refund) ? Math.abs(refund) : 0;
    item.units += Number.isFinite(units) ? units : 0;
    item.returns += isReturn ? 1 : 0;
    if (orderId) {
      if (!orderIds.has(bucket.key)) orderIds.set(bucket.key, new Set());
      orderIds.get(bucket.key).add(String(orderId));
    }
  };

  imports.filter((item) => item.reportType === "orders").flatMap((item) => item.rows).forEach((row) => {
    const revenue = row.amount ?? (Number.isFinite(row.unitPrice) && Number.isFinite(row.quantity) ? row.unitPrice * row.quantity : null);
    add(row.date, revenue, 0, row.quantity, row.orderId, false);
  });
  imports.filter((item) => item.reportType === "payments").flatMap((item) => item.rows).forEach((row) => {
    if (row.transactionType !== "refund" && !Number.isFinite(row.refund)) return;
    add(row.date, 0, row.refund ?? row.amount, 0, null, false);
  });
  calculateReturns(imports).records.forEach((row) => add(row.date, 0, 0, row.quantity, null, true));

  const rows = [...buckets.values()];
  rows.forEach((item) => { item.orders = orderIds.get(item.key)?.size ?? 0; });
  return rows.sort((first, second) => first.key.localeCompare(second.key));
}

const roundTo = (value, places = 2) => (Number.isFinite(value) ? Math.round(value * 10 ** places) / 10 ** places : null);

// What the AI assistant may see: aggregates, product names and SKUs only. Customer names, contacts,
// IDs and free-text feedback never leave the browser.
export function getMarketplaceNames(imports) {
  return [...new Set(imports.flatMap((item) => item.rows.map((row) => String(row.marketplace ?? "").trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b));
}

function marketplaceWorkspaceSummary(imports, marketplace) {
  const scopedImports = imports.map((item) => ({
    ...item,
    rows: item.rows.filter((row) => String(row.marketplace ?? "").trim() === marketplace),
  })).filter((item) => item.rows.length);
  const orders = new Map(calculateMonthlyOrders(scopedImports).map((item) => [item.month, item.orders]));
  const audit = calculatePaymentAudit(scopedImports);
  const returns = calculateReturns(scopedImports);
  return {
    marketplace,
    monthly: calculateMonthlyTotals(scopedImports).slice(-12).map((item) => ({
      month: item.month,
      revenue: roundTo(item.revenue),
      refunds: roundTo(item.refunds),
      returns: item.returns,
      orders: orders.get(item.month) ?? 0,
    })),
    payments: {
      ordersChecked: audit.orderCount,
      discrepancyCount: audit.discrepancyCount,
      netDifference: roundTo(audit.differenceTotal),
    },
    returns: {
      totalReturns: returns.totalReturns,
      returnRatePercent: returns.returnRate === null ? null : roundTo(returns.returnRate * 100, 1),
      mostReturnedProducts: returns.productCounts.slice(0, 5),
    },
  };
}

export function buildWorkspaceSummary(imports, selectedMarketplaces = [], stockOverrides = []) {
  const availableMarketplaces = getMarketplaceNames(imports);
  // Preserve explicitly selected custom marketplaces even before their first report is imported.
  const selected = [...new Set(selectedMarketplaces.map((marketplace) => String(marketplace).trim()).filter(Boolean))];
  const scopedImports = selected.length
    ? imports.map((item) => ({
      ...item,
      rows: item.rows.filter((row) => selected.includes(String(row.marketplace ?? "").trim())),
    })).filter((item) => item.rows.length)
    : imports;
  const inventoryImports = selected.length
    ? imports.filter((item) => ["orders", "products"].includes(item.reportType)).map((item) => ({
      ...item,
      rows: item.rows.filter((row) => {
        const marketplace = String(row.marketplace ?? "").trim();
        return item.reportType === "products"
          ? !marketplace || selected.includes(marketplace)
          : selected.includes(marketplace);
      }),
    })).filter((item) => item.rows.length)
    : scopedImports;
  const orders = new Map(calculateMonthlyOrders(scopedImports).map((item) => [item.month, item.orders]));
  const audit = calculatePaymentAudit(scopedImports);
  const returns = calculateReturns(scopedImports);
  const inventoryInsights = calculateInventoryInsights(inventoryImports, new Date(), stockOverrides);
  const inventoryLimit = 200;
  return {
    marketplaceScope: {
      selected: selected.length ? selected : availableMarketplaces,
      available: [...new Set([...availableMarketplaces, ...selected])],
      unattributedRowsExcluded: selected.length
        ? imports.reduce((count, item) => count + item.rows.filter((row) => !String(row.marketplace ?? "").trim()).length, 0)
        : 0,
    },
    marketplaceBreakdown: (selected.length ? selected : availableMarketplaces).slice(0, 8)
      .map((marketplace) => marketplaceWorkspaceSummary(imports, marketplace)),
    reportRows: scopedImports.reduce((counts, item) => ({ ...counts, [item.reportType]: (counts[item.reportType] ?? 0) + item.rows.length }), {}),
    monthly: calculateMonthlyTotals(scopedImports).slice(-18).map((item) => ({
      month: item.month,
      revenue: roundTo(item.revenue),
      refunds: roundTo(item.refunds),
      returns: item.returns,
      orders: orders.get(item.month) ?? 0,
    })),
    payments: {
      ordersChecked: audit.orderCount,
      matched: audit.matchedCount,
      discrepancyCount: audit.discrepancyCount,
      expectedTotal: roundTo(audit.expectedTotal),
      recordedTotal: roundTo(audit.actualTotal),
      netDifference: roundTo(audit.differenceTotal),
    },
    returns: {
      totalReturns: returns.totalReturns,
      returnRatePercent: returns.returnRate === null ? null : roundTo(returns.returnRate * 100, 1),
      returnedOrders: returns.returnedOrderCount,
      orders: returns.orderCount,
      reasons: [...returns.categoryCounts].sort((first, second) => second.value - first.value).slice(0, 8),
      mostReturnedProducts: returns.productCounts.slice(0, 10),
    },
    inventorySummary: {
      products: inventoryInsights.length,
      productsWithStock: inventoryInsights.filter((item) => item.stock !== null).length,
      totalUnits: inventoryInsights.reduce((total, item) => total + (item.stock ?? 0), 0),
      outOfStock: inventoryInsights.filter((item) => item.stock === 0).length,
      reorderSuggested: inventoryInsights.filter((item) => item.recommendedReorder > 0).length,
      stockUnknown: inventoryInsights.filter((item) => item.stock === null).length,
      omittedProducts: Math.max(0, inventoryInsights.length - inventoryLimit),
    },
    inventory: inventoryInsights.slice(0, inventoryLimit).map((item) => ({
      name: String(item.name).slice(0, 120),
      sku: String(item.sku).slice(0, 80),
      stock: item.stock,
      averageMonthlyDemand: roundTo(item.averageMonthlyDemand, 1),
      forecastMonthlyDemand: roundTo(item.forecastMonthlyDemand, 1),
      targetStock: item.targetStock,
      recommendedReorder: item.recommendedReorder,
      latestMonth: item.latestMonth,
      latestUnits: item.latestUnits,
      change: roundTo(item.change),
      monthlySalesHistory: item.monthlySalesHistory.slice(-6),
    })),
    currency: "Amounts use the units and currency of the source reports; nothing is converted.",
  };
}

export function buildSellerSummaryRows(imports, stockOverrides = [], productCosts = [], now = new Date()) {
  const rows = [];
  const monthly = new Map(calculateMonthlyTotals(imports).map((item) => [item.month, item]));
  const monthlyOrders = new Map(calculateMonthlyOrders(imports).map((item) => [item.month, item.orders]));
  const months = [...new Set([...monthly.keys(), ...monthlyOrders.keys()])].sort();

  months.forEach((month) => {
    const totals = monthly.get(month) || { revenue: 0, refunds: 0, returns: 0 };
    const metrics = {
      revenue: totals.revenue,
      refunds: totals.refunds,
      orders: monthlyOrders.get(month) || 0,
      returns: totals.returns,
    };
    Object.entries(metrics).forEach(([metric, value]) => {
      rows.push({ section: "monthly", item: month, metric, value: roundTo(value), note: "" });
    });
  });

  const audit = calculatePaymentAudit(imports);
  [
    ["expected", audit.expectedTotal],
    ["recorded", audit.actualTotal],
    ["difference", audit.differenceTotal],
    ["matched", audit.matchedCount],
    ["flagged", audit.discrepancyCount],
  ].forEach(([metric, value]) => {
    rows.push({ section: "paymentAudit", item: "allActiveReports", metric, value: roundTo(value), note: "" });
  });

  const returns = calculateReturns(imports);
  rows.push({ section: "returns", item: "allActiveReports", metric: "totalReturns", value: returns.totalReturns, note: "" });
  rows.push({
    section: "returns",
    item: "allActiveReports",
    metric: "returnRate",
    value: returns.returnRate === null ? null : roundTo(returns.returnRate * 100, 1),
    note: returns.returnRate === null ? "ordersRequired" : "",
  });
  returns.categoryCounts.forEach(({ name, value }) => {
    rows.push({ section: "returnReasons", item: name, metric: "records", value, note: "" });
  });

  calculateProductCatalog(imports, stockOverrides, productCosts, now).forEach((product) => {
    const profitability = product.profitability;
    const note = profitability.costsAvailable ? "" : "productCostsRequired";
    [
      ["revenue", profitability.revenue],
      ["netProfit", profitability.netProfit],
      ["netMargin", profitability.netMargin === null ? null : roundTo(profitability.netMargin * 100, 1)],
      ["stock", product.stock],
    ].forEach(([metric, value]) => {
      rows.push({ section: "products", item: product.name, metric, value: roundTo(value), note });
    });
  });

  const latestDates = new Map();
  imports.forEach((item) => {
    item.rows.forEach((row) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date || "")) return;
      const current = latestDates.get(item.reportType) || "";
      if (row.date > current) latestDates.set(item.reportType, row.date);
    });
  });
  reportTypes.forEach((reportType) => {
    const latestDate = latestDates.get(reportType) || "";
    rows.push({
      section: "reportCoverage",
      item: reportType,
      metric: "latestDataDate",
      value: latestDate,
      note: latestDate ? "" : "dateUnavailable",
    });
  });
  rows.push({
    section: "reportCoverage",
    item: "allActiveReports",
    metric: "currencyNote",
    value: "",
    note: "sourceCurrencyNote",
  });

  return rows;
}
