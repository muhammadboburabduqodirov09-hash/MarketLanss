# Marketplace Intelligence

A JavaScript, Next.js App Router, and Tailwind CSS local-first app for importing marketplace CSV/XLS/XLSX reports, auditing settlements, and investigating returns. Data processing is deterministic; the app does not connect to marketplace APIs. An optional Gemini AI assistant (Google Gemini API, free tier) answers questions about the imported data and writes stock advice when configured. Excel parsing uses a maintained SheetJS-compatible release because the npm `xlsx` package version is affected by published security advisories.

## Run locally

Requirements: Node.js 20.9 or newer and npm.

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. To create a production build, run `npm run build`, then `npm start`.

## Data storage and environment

By default, the app stores imports and the selected interface language in `data/store.json` through the server-side `/api/store` route. To use a Neon Postgres database instead (free plan, no card), copy `.env.example` to `.env.local` and set `DATABASE_URL` to the connection string from the Neon console. When `DATABASE_URL` is set, the whole dataset is one JSON row in the `app_store` table, which the app creates on first use; otherwise it uses the local JSON file. `LOCAL_STORE_PATH` changes the local file location.

Keep the actual connection string in `.env.local`; never commit it or expose it through a `NEXT_PUBLIC_` variable. The `.env*` files are ignored by Git. Render and Vercel do not deploy your local `.env` file. Add `DATABASE_URL` to the service's environment settings and redeploy; without it, the temporary deployment filesystem cannot reliably save data. `DATABASE_URL` must be a PostgreSQL URL supported by Neon, not a MongoDB URL.

For Render, use a Node web service with build command `npm install && npm run build` and start command `npm start`. Add the Neon PostgreSQL `DATABASE_URL` and `TELEGRAM_BOT_TOKEN` under the service's **Environment** settings.

Telegram alerts can be configured with only `TELEGRAM_BOT_TOKEN` from BotFather. In Telegram, search for the official, verified **@BotFather**, send `/newbot`, choose a display name and a unique username ending in `bot`, then copy its token. Set the token in `.env.local` for local development or in Render's **Environment** settings for the deployed app; do not commit it or use a `NEXT_PUBLIC_` variable. Search for your new bot by username, press **Start**, then click **Connect and send test** in Settings. The server discovers and saves the private chat ID automatically. `TELEGRAM_CHAT_ID` is optional if you prefer to set it explicitly. Alerts use the language selected in the app and run when data is saved/imported, not from a live marketplace feed.

This MVP stores one shared dataset and has no user accounts, authentication, or per-user data isolation. Anyone who can reach the deployed site can access its pages and data APIs. Do not use it for private or sensitive data or expose it publicly until real authentication and access controls are implemented.

The whole workspace is saved in one request, so a save is refused with a clear message above 4 MB (Vercel accepts request bodies up to 4.5 MB). This fits roughly 10,000 order rows in total.

## Demo and sample files

On Overview, choose **Load demo data**. Fictional reports are generated and sent through the same column recognition, row mapping, validation, and calculation functions used by uploaded data. The demo has 120 orders, payment transactions, 24 return records, feedback, and six products. Its payment report intentionally contains two changed amounts and a duplicate payment.

The generated CSV samples are in `public/samples/` and are downloadable from Help. The returns sample uses clearly fictional buyer identities, reserved example.com email addresses, and non-routable 202-555 numbers; Telegram values are intentionally invalid examples. It contains no marketplace conversation or account links. Regenerate the samples with:

```powershell
npm run samples
```

The Products page combines product/inventory imports with dated order history. It can show cards, rows, or a compact list; product details include weekly, monthly, and yearly unit sales, descriptions, offers, and popularity by yearly sales. Seller-edited stock is saved as a product-keyed override in the same local store (or database record) as imports. The product sample includes stock, descriptions, and sample promotions; demo order dates roll across the last year so each sales period can be explored.

Product details also include a reverse break-even calculator. Set a target net margin, marketplace commission, and per-unit logistics cost to get a minimum listing price that factors in imported order return rate, active discounts, and dated product costs. Historical fee data supplies the initial commission estimate; editable assumptions are saved per product. Telegram can alert when a newly saved order shows a realized unit sale below break-even, and when imported stock falls below a data-based reorder target. Reorder estimates use recent recorded sales, bounded sales momentum, and same-month seasonality only when enough history exists; the target covers 30 days of forecast demand plus a 7-day buffer. They are directional estimates based only on imported sales, not live market trends or supplier lead times. Alerts use the app's selected language and run when data is saved/imported, not from a live marketplace feed. Returns are estimated from all imported orders, and the calculator does not include taxes or overhead.

To change the file used for current inventory, open Settings and choose a CSV or Excel inventory file. The file must have recognizable product-name or SKU and stock-quantity columns, and every row must contain a non-negative whole-number stock quantity. Replacing the inventory source preserves order history and other reports, but removes previous product imports and manual stock edits. Files are parsed in the browser and saved with the local workspace.

## Import workflow

Choose a report type, then select or drop a CSV, XLSX, or XLS file (up to 10 MB / 100,000 rows). The importer guesses the report type from the file name and, when the name is generic, from recognizable columns; you can still change the report-type dropdown yourself. Confirm the proposed column mappings; ambiguous amount columns are not mapped automatically. Confirmed mappings are remembered in the current browser for the same report type and set of headers, and are applied as suggestions the next time; review them before importing. Review the preview and warnings, then import. Returns require an order ID and a return reason or customer-feedback column; customer details, marketplace reference, stock quantity, and conversation URL are optional. Rows with missing values and duplicates are retained, not silently discarded. Original row values and unmapped fields are retained with each standardized row.

The importer fingerprints parsed report contents to identify repeated active imports and compares date ranges for reports of the same type. For overlaps, choose to keep both files in analytics or move the overlapping reports to **Previous files**; previous reports remain recoverable. Inventory reports are treated as snapshots and offered for replacement. After import, the dashboard and importer compare the latest dates inside active report types and non-blockingly identify reports that may end earlier. Different report types may naturally cover different periods, so review the dates before uploading replacements.

Open **Import history** to compare each file's data coverage and correct imported standardized values in the browser without reopening the source spreadsheet. Corrections are saved to the workspace and flow into analysis for active imports; the original row values are retained for reference. The correction screen can also download the corrected rows as CSV. Use the **Currently used** and **Previous files** tabs to include or exclude imports from analytics. Archiving keeps a report and its corrections; restoring it makes it active again. New imports are active by default. The dashboard's **Export seller report** downloads a CSV containing monthly totals, payment audit results, return categories, product profitability, and report date coverage.

Payments are matched by order ID. Expected values use order totals (or quantity × unit price) plus signed, explicitly categorized settlement adjustments; see the auditor for the calculation explanation. Return reason categories are keyword suggestions and editable. Returns can be filtered, searched, sorted, and explored by clicking chart categories. The detail view shows the imported explanation and customer fields as provided; it does not invent missing contacts or marketplace links. A conversation link is only opened when a valid HTTP(S) URL was included in the imported report. Return rate is only available when order data is imported.

Stock reorder warnings use explainable rules over dated order quantities and imported stock levels. Treat them as directional estimates, not purchase orders.

The optional AI panel has two parts, both running on Google `gemini-3.8-flash` through the official `@google/genai` SDK (Interactions API, `store: false`). If the main model is out of free quota (HTTP 429), missing (404) or down (5xx), the request is retried on the backup `gemini-3.5-flash-lite`, and the main model is skipped for the next minute. Chat falls back only while no text has been shown, so one answer never mixes two models. Key and request errors are not retried. Both models are listed in `GEMINI_MODELS` in `src/lib/gemini.js`:

- **Chat** (`/api/chat`, streamed): ask about sales, returns, payments or stock. Gemini receives an aggregate workspace summary built by `buildWorkspaceSummary` in `src/lib/data.js` (monthly totals, payment check results, return reason counts, product names, SKUs and stock levels) plus the conversation. Customer names, contacts, IDs and feedback text are never sent.
- **Stock analysis** (`/api/analytics`): product, stock and dated unit-sales data, returned as schema-constrained JSON and re-validated with Zod. Seasonality is considered only when the history or the seller-provided market context supports it.

The model runs on the Gemini API free tier: no card is needed, but Google applies per-project request limits (see AI Studio) and may use free-tier prompts to improve its products. Treat answers as hypotheses, not forecasts or purchase orders. Create a free key at aistudio.google.com, put it in the ignored `.env.local` as `GEMINI_API_KEY=...` (and in the Vercel project environment variables when deployed), then restart or redeploy the app.

Use the language selector to choose English, Russian, or Uzbek for application labels and analysis. Imported source values are not translated or modified.

## Checks

```powershell
npm test
npm run lint
npm run build
```

## Limitations

- Local JSON and Neon Postgres storage in this MVP are for a single-user development/demo deployment; the app has one shared password, not user accounts or multi-user data isolation.
- Login/register routes explain that authentication is not configured; they do not collect credentials.
- Currency is not detected or converted. Amounts remain in the source report's units.
- Matching and return categories are deterministic and depend on the imported fields and marketplace report semantics.
- The project intentionally has no live marketplace messaging or external AI integration. Local inventory recommendations are deterministic and depend on the imported data's dates, product identifiers, and stock quantities.
