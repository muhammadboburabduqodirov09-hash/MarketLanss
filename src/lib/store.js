import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { getStoreSql } from "@/lib/db";

const root = process.cwd();
const file = process.env.LOCAL_STORE_PATH
  ? path.resolve(root, process.env.LOCAL_STORE_PATH)
  : path.join(root, "data", "store.json");

export async function loadStore() {
  const sql = await getStoreSql();
  if (sql) {
    const [row] = await sql`select data from app_store where id = 'main'`;
    return row?.data ?? { imports: [], stockOverrides: [], productCosts: [], productPricing: [], selectedMarketplaces: [], language: "en" };
  }
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { imports: [], stockOverrides: [], productCosts: [], productPricing: [], selectedMarketplaces: [], language: "en" };
    throw error;
  }
}

export async function saveStore(store) {
  const sql = await getStoreSql();
  if (sql) {
    await sql`
      insert into app_store (id, data) values ('main', ${JSON.stringify(store)}::jsonb)
      on conflict (id) do update set data = excluded.data, updated_at = now()`;
    return;
  }
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, JSON.stringify(store), "utf8");
  await rename(temporary, file);
}
