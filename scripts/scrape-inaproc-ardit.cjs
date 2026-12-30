/* eslint-disable @typescript-eslint/no-require-imports -- skrip CommonJS yang dijalankan manual */
/**
 * Scrape katalog produk Ardit Solusi Nusantara dari katalog.inaproc.id (GraphQL publik)
 * lalu tulis Excel yang header-nya identik dengan template import katalog MabelHub
 * (EXCEL_KATALOG_COLUMNS di src/lib/katalog-excel-helper.ts).
 *
 *   node scripts/scrape-inaproc-ardit.cjs [--provider ardit|mabel|mekar]   # semua produk (default ardit)
 *   node scripts/scrape-inaproc-ardit.cjs --limit 5       # uji 5 produk
 *   node scripts/scrape-inaproc-ardit.cjs --no-cache      # abaikan cache detail
 *
 * Kategori/Sub Kategori dicocokkan ke koleksi category_mappings (hanya dibaca).
 * Perlu MONGODB_URI & MONGODB_DB di .env.local. Cache mentah: scripts/.cache/inaproc-ardit.json
 * (dipakai ulang bila proses terputus). Output: scripts/output/ardit-katalog-<tanggal>.xlsx
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
for (const line of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}
const { MongoClient } = require("mongodb");
const { classify, MAIN_PRODUCT_NAME } = require("./inaproc-classify.cjs");
const XLSX = require("xlsx-js-style");

const GRAPHQL = "https://katalog.inaproc.id/graphql";
// sellerId = institusiId penyedia (bukan id company); linkKey = kolom template untuk link produk
const PROVIDERS = {
  ardit: { username: "ardit-solusi-nusantara", sellerId: "01JN2R87EFXAJBX102W90VCV04", name: "ARDIT SOLUSI NUSANTARA", linkKey: "linkArdit" },
  mabel: { username: "mabel-solusi-mandiri", sellerId: "01J54V6Y7V9HY3D9SEYATX4FPY", name: "MABEL SOLUSI MANDIRI", linkKey: "linkMabel" },
  mekar: { username: "mekar-kreasi-mandiri", sellerId: "01JBTMQ1VPBS5NZS4PY1J4F59J", name: "MEKAR KREASI MANDIRI", linkKey: "linkMekar" },
};
const PER_PAGE = 50;
const DETAIL_CONCURRENCY = 3;
const DELAY_MS = 250;

const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const PROVIDER_ID = argVal("--provider") || "ardit";
if (!PROVIDERS[PROVIDER_ID]) throw new Error(`--provider harus salah satu: ${Object.keys(PROVIDERS).join(", ")}`);
const { username: USERNAME, sellerId: SELLER_ID, name: PROVIDER_NAME, linkKey: LINK_KEY } = PROVIDERS[PROVIDER_ID];
const LIMIT = argVal("--limit") ? Number(argVal("--limit")) : Infinity;
const USE_CACHE = !args.includes("--no-cache");
const CACHE_FILE = path.join(__dirname, ".cache", `inaproc-${PROVIDER_ID}.json`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toKey = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

const CATEGORY_LABELS = {
  MEUBELAIR: "Meubelair",
  ELEKTRONIK_HOME_USE: "Elektronik - Home Use",
  ELEKTRONIK_OFFICE: "Elektronik - Office",
  ELEKTRONIK_INSTALASI: "Elektronik - Instalasi",
  MAIN_PRODUCT_DAN_LAINNYA: "Main Product + Lainnya",
};
/** Katalog memecah "Main Product + Lainnya": nama memuat HDe/Mabo/Mobo = Main Product, selebihnya Lainnya (lihat catalogCategoryFor di src/lib/roles.ts). */
function categoryLabel(key, productName = "") {
  if (key === "MAIN_PRODUCT_DAN_LAINNYA") return MAIN_PRODUCT_NAME.test(productName) ? "Main Product" : "Lainnya";
  if (CATEGORY_LABELS[key]) return CATEGORY_LABELS[key];
  return String(key)
    .split("_")
    .map((w) => (w.length <= 3 ? w : w[0] + w.slice(1).toLowerCase()))
    .join(" ");
}

async function gql(query, variables, attempt = 1) {
  try {
    const res = await fetch(GRAPHQL, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 MabelHub-Scraper" },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; "));
    return json.data;
  } catch (error) {
    if (attempt >= 5) throw error;
    await sleep(1000 * 2 ** attempt);
    return gql(query, variables, attempt + 1);
  }
}

const LIST_QUERY = `query($input: SearchProductInput!){searchProducts(input:$input){
  ... on ListSearchProductResponse{ total lastPage items{
    id name slug defaultPrice minPrice ppnPercentage isSellerUMKK images
    tkdn{ value bmpValue tkdnBmp } location{ name child{ name } }
    variants{ price } brand{ brandName } category{ name } } }
  ... on GenericError{ message code } }}`;

const DETAIL_QUERY = `query($username:String!,$slug:String!){getProductBySlug(slug:$slug,username:$username){
  ... on Product{ id name description kbki brand{ brandName } category{ id name }
    images{ imageUrl } productInformations{
      mainInformations{ name value } additionalInformations{ name value } } }
  ... on GenericError{ message code } }}`;

async function fetchList() {
  const items = [];
  let page = 1;
  let lastPage = 1;
  do {
    const data = await gql(LIST_QUERY, {
      input: {
        sort: [],
        filter: { strategy: "SELLER_CATALOGUE", sellerId: SELLER_ID },
        pagination: { page, perPage: PER_PAGE },
      },
    });
    const r = data.searchProducts;
    if (r.code) throw new Error(`searchProducts: ${r.message}`);
    lastPage = r.lastPage;
    items.push(...(r.items || []));
    console.log(`Daftar halaman ${page}/${lastPage} (${items.length}/${r.total})`);
    page++;
    await sleep(DELAY_MS);
  } while (page <= lastPage && items.length < LIMIT);
  return items.slice(0, LIMIT);
}

async function fetchDetails(list, cache) {
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const item = list[next++];
      if (cache[item.slug]) {
        done++;
        continue;
      }
      const data = await gql(DETAIL_QUERY, { username: USERNAME, slug: item.slug });
      const d = data.getProductBySlug;
      if (!d || d.code) {
        console.warn(`  [SKIP] ${item.slug}: ${d?.message || "tidak ada data"}`);
      } else {
        cache[item.slug] = d;
      }
      done++;
      if (done % 25 === 0) {
        console.log(`Detail ${done}/${list.length}`);
        fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
      }
      await sleep(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: DETAIL_CONCURRENCY }, worker));
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
}

/** Kolom template: [{key, header}] dibaca dari sumber agar selalu sinkron dengan EXCEL_KATALOG_COLUMNS. */
function readTemplateColumns() {
  const src = fs.readFileSync(path.join(ROOT, "src", "lib", "katalog-excel-helper.ts"), "utf8");
  const block = src.slice(src.indexOf("export const EXCEL_KATALOG_COLUMNS"), src.indexOf("// ─── Generate Template Workbook"));
  const cols = [];
  const re = /key:\s*"([A-Za-z0-9]+)",\s*header:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(block))) cols.push({ key: m[1], header: m[2] });
  if (cols.length < 20) throw new Error("Gagal membaca EXCEL_KATALOG_COLUMNS");
  return cols;
}

const clean = (v) => String(v ?? "").replace(/ /g, " ").trim();
const titleCase = (s) =>
  clean(s)
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase());
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

function buildRow(item, detail, mapping) {
  const main = detail?.productInformations?.mainInformations || [];
  const extra = detail?.productInformations?.additionalInformations || [];
  const all = [...main, ...extra];
  const info = (...names) => {
    for (const n of names) {
      const f = all.find((x) => toKey(x.name) === toKey(n));
      if (f && clean(f.value)) return clean(f.value);
    }
    return "";
  };

  const specLines = [];
  for (const { name, value } of all) {
    const v = clean(value);
    if (!v || toKey(name) === "merek") continue;
    // inaproc memisah butir spesifikasi dengan "│"
    specLines.push(`${clean(name)}: ${v.split("│").map((x) => x.trim()).filter(Boolean).join("\n")}`);
  }

  const sniText = all.filter((x) => /\bsni\b/i.test(x.name)).map((x) => clean(x.value)).find(Boolean) || "";
  const price = item.defaultPrice || item.minPrice || item.variants?.[0]?.price || 0;
  const images = detail?.images?.map((i) => i.imageUrl).filter(Boolean) || [];
  const lokasi = item.location?.name ? titleCase(item.location.name) : "";
  const kota = item.location?.child?.name ? titleCase(item.location.child.name) : "";

  return {
    namaProduk: clean(item.name),
    kategori: mapping ? categoryLabel(mapping.group, item.name) : "",
    subKategori: mapping ? mapping.subKategori : "",
    merek: info("Merek") || clean(detail?.brand?.brandName || item.brand?.brandName),
    sku: info("Tipe"),
    spesifikasi: specLines.join("\n"),
    hargaProduk: Math.round(price),
    hargaPartner: "",
    linkMabel: "",
    linkArdit: "",
    linkMekar: "",
    [LINK_KEY]: `https://katalog.inaproc.id/${USERNAME}/${item.slug}`,
    persenPajak: item.ppnPercentage ?? 11,
    jumlahStok: 1,
    satuanProduk: "Unit",
    nilaiTkdn: round2(item.tkdn?.value),
    nilaiBmp: round2(item.tkdn?.bmpValue),
    namaPenyedia: PROVIDER_NAME,
    namaPic: "",
    noHpPic: "",
    jenisPenyedia: item.isSellerUMKK ? "UMKK" : "Non UMKK",
    lokasiPenyedia: lokasi,
    dikirimDari: kota || lokasi,
    beratProduk: "",
    dimensiProduk: "",
    garansi: info("Garansi"),
    kelengkapanProduk: info("Kelengkapan Produk"),
    deskripsi: clean(detail?.description),
    kodeKbki: clean(detail?.kbki),
    fotoUtama: images[0] || item.images?.[0] || "",
    sertifikatSni: sniText ? "Ada" : "Tidak ada",
    nomorSni: sniText && !/^(ada|memiliki)$/i.test(sniText) ? sniText : "",
    statusDraf: "Ya",
  };
}

const HEADER_STYLE = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10, name: "Calibri" },
  fill: { patternType: "solid", fgColor: { rgb: "1D4ED8" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
};
const REQUIRED_STYLE = { ...HEADER_STYLE, fill: { patternType: "solid", fgColor: { rgb: "B91C1C" } } };

async function main() {
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.mkdirSync(path.join(__dirname, "output"), { recursive: true });

  const columns = readTemplateColumns();

  // 1. category_mappings (hanya dibaca)
  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  const mappings = new Map();
  try {
    const docs = await client.db(process.env.MONGODB_DB).collection("category_mappings").find({ aktif: true }).toArray();
    for (const d of docs) mappings.set(d.subKategoriKey || toKey(d.subKategori), { subKategori: d.subKategori, group: d.group });
  } finally {
    await client.close();
  }
  console.log(`category_mappings aktif: ${mappings.size}`);

  // Alias kategori inaproc -> sub kategori Mabel (scripts/inaproc-category-alias.json)
  const alias = {};
  const aliasFile = JSON.parse(fs.readFileSync(path.join(__dirname, "inaproc-category-alias.json"), "utf8"));
  for (const [from, to] of Object.entries(aliasFile)) {
    if (!mappings.has(toKey(to))) console.warn(`  [ALIAS] "${from}" -> "${to}" tidak ada di category_mappings`);
    alias[toKey(from)] = to;
  }

  // 2. daftar + detail
  const list = await fetchList();
  const cache = USE_CACHE && fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) : {};
  await fetchDetails(list, cache);

  // 3. mapping ke baris template
  const rows = [];
  const unmatched = new Map();
  for (const item of list) {
    const detail = cache[item.slug];
    if (!detail) continue;
    const catName = clean(detail.category?.name || item.category?.name);
    // 1) aturan nama produk, 2) alias kategori inaproc, 3) cocok persis nama kategori, 4) Others
    const cls = classify(item.name, catName, alias, toKey);
    let mapping = cls.sub ? mappings.get(toKey(cls.sub)) : null;
    if (cls.sub && !mapping) console.warn(`  [ATURAN] sub "${cls.sub}" tidak ada di category_mappings (${item.name})`);
    if (!mapping && cls.by === "fallback") mapping = mappings.get(toKey(catName)) || null;
    if (!mapping) {
      // tidak masuk sub kategori manapun -> Main Product + Lainnya / Others
      mapping = { subKategori: "Others", group: "MAIN_PRODUCT_DAN_LAINNYA" };
      const u = unmatched.get(catName) || { count: 0, contoh: [] };
      u.count++;
      if (u.contoh.length < 3) u.contoh.push(item.name);
      unmatched.set(catName, u);
    }
    const row = buildRow(item, detail, mapping);
    row._via = cls.by;
    row._cat = catName;
    rows.push(row);
  }

  // Harga 0 ditolak import (harga harus > 0): pisahkan ke sheet "Harga 0 (dilewati)"
  const zeroPrice = rows.filter((x) => !(x.hargaProduk > 0));
  rows.splice(0, rows.length, ...rows.filter((x) => x.hargaProduk > 0));
  console.log(`Harga 0 di inaproc (dilewati): ${zeroPrice.length}`);

  // 4. workbook: header identik template
  const unknown = Object.keys(rows[0] || {}).filter((k) => !k.startsWith("_") && !columns.some((c) => c.key === k));
  if (unknown.length) throw new Error(`Kolom tidak ada di template: ${unknown.join(", ")}`);

  const ws = {};
  columns.forEach((c, ci) => {
    ws[XLSX.utils.encode_cell({ r: 0, c: ci })] = { t: "s", v: c.header, s: c.header.includes("*") ? REQUIRED_STYLE : HEADER_STYLE };
  });
  rows.forEach((row, ri) => {
    columns.forEach((c, ci) => {
      const v = row[c.key] ?? "";
      ws[XLSX.utils.encode_cell({ r: ri + 1, c: ci })] =
        typeof v === "number" ? { t: "n", v } : { t: "s", v: String(v), s: { alignment: { wrapText: true, vertical: "top" } } };
    });
  });
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: columns.length - 1 } });
  ws["!cols"] = columns.map((c) => ({ wch: c.key === "spesifikasi" || c.key === "deskripsi" ? 50 : c.key === "namaProduk" ? 40 : 20 }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Template Produk");

  const checkRows = [["Kategori inaproc (masuk Lainnya / Others)", "Jumlah produk", "Contoh produk"]];
  [...unmatched.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .forEach(([name, u]) => checkRows.push([name || "(kosong)", u.count, u.contoh.join(" ; ")]));
  const wsCheck = XLSX.utils.aoa_to_sheet(checkRows);
  wsCheck["!cols"] = [{ wch: 50 }, { wch: 16 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, wsCheck, "Perlu Dicek");
  if (zeroPrice.length) {
    const wsZero = XLSX.utils.aoa_to_sheet([["Nama produk", "Link", "Kategori inaproc"], ...zeroPrice.map((x) => [x.namaProduk, x[LINK_KEY], x._cat])]);
    wsZero["!cols"] = [{ wch: 60 }, { wch: 70 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, wsZero, "Harga 0 (dilewati)");
  }

  const out = path.join(__dirname, "output", `${PROVIDER_ID}-katalog-${new Date().toISOString().slice(0, 10)}${LIMIT !== Infinity ? `-limit${LIMIT}` : ""}.xlsx`);
  XLSX.writeFile(wb, out);

  const others = rows.filter((r) => r.subKategori === "Others").length;
  console.log(`\nSelesai: ${rows.length} produk -> ${out}`);
  console.log(`Masuk sub kategori existing: ${rows.length - others}, Others (Lainnya): ${others}`);
  // audit: sebaran per sub kategori + asal kategori inaproc (untuk review manual)
  const audit = {};
  for (const r of rows) {
    const k = `${r.subKategori}`;
    (audit[k] ??= []).push(`${r._cat} :: ${r.namaProduk.slice(0, 50)}`);
  }
  fs.writeFileSync(path.join(__dirname, "output", `audit-klasifikasi-${PROVIDER_ID}.json`), JSON.stringify(audit, null, 1));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
