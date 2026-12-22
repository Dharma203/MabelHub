/**
 * Injeksi "PRICE LIST 2026 B2B" ke koleksi katalog_produk.
 * Data: scripts/data/price-list-2026-b2b.json (salinan spreadsheet).
 * Uji dulu:  node --env-file=.env.local scripts/inject-price-list-b2b.js
 * Jalankan:  node --env-file=.env.local scripts/inject-price-list-b2b.js --apply
 * Publikasi:  node --env-file=.env.local scripts/inject-price-list-b2b.js --publish   (hanya statusDraf=false untuk produk price list)
 *
 * Produk lama yang namanya cocok hanya diperbarui harganya (SRP, Harga Partner, TKDN) dan dicatat di riwayatHarga;
 * produk yang belum ada dibuat baru berstatus draf. Baris yang cocok dengan lebih dari satu produk dilewati dan dilaporkan.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- skrip Node CommonJS
const { MongoClient } = require("mongodb");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- skrip Node CommonJS
const rows = require("./data/price-list-2026-b2b.json");

const PPN_SHEET = 1.11; // SRP/Partner di spreadsheet sudah termasuk PPN 11%; hargaProduk di katalog sebelum pajak.
const SOURCE = "price-list-2026-b2b";
const USER = "Import Price List B2B 2026";

const digits = (s) => Number(String(s ?? "").replace(/[^0-9]/g, "")) || 0;
const beforeTax = (v) => Math.round(digits(v) / PPN_SHEET);

/** Kunci pencocokan: abaikan huruf besar/kecil, "IL", tanda hubung, kurung, dan kata "OPS". */
function matchKey(name) {
  const gst = /gst[-\s]?(\d+(?:\.\d+)?)/i.exec(name);
  if (gst) return `gst${gst[1]}${/open/i.test(name) ? "open" : "silent"}`;
  return String(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, (m) => (/^\(h\d+\)$/.test(m) ? m : " "))
    .replace(/\b(il|ops)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

const brandOf = (name) => (/mabo/i.test(name) ? "MABO POWER" : "HDE");

async function main() {
  const apply = process.argv.includes("--apply");
  const publish = process.argv.includes("--publish");
  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  try {
    const col = client.db(process.env.MONGODB_DB).collection("katalog_produk");
    const existing = await col
      .find({ merek: { $in: ["HDE", "MABO POWER"] } })
      .project({ namaProduk: 1, subKategori: 1, merek: 1, hargaProduk: 1, hargaPartner: 1, persenPajak: 1, tkdnBmp: 1 })
      .toArray();
    const byKey = new Map();
    for (const doc of existing) {
      const key = matchKey(doc.namaProduk);
      byKey.set(key, [...(byKey.get(key) ?? []), doc]);
    }
    const templates = Object.fromEntries(
      await Promise.all(
        ["HDE", "MABO POWER"].map(async (m) => [m, await col.findOne({ merek: m, namaPenyedia: { $exists: true } })]),
      ),
    );

    const report = { update: [], create: [], ambiguous: [] };
    const now = new Date();
    const stamp = now.toISOString();
    for (const row of rows) {
      const hargaProduk = beforeTax(row.srp);
      const hargaPartner = beforeTax(row.partner);
      const tkdn = row.tkdn ? Number(String(row.tkdn).replace("%", "")) : null;
      let candidates = byKey.get(matchKey(row.nama)) ?? [];
      // Beberapa kandidat: pilih yang namanya terpendek bila unik (varian berlabel tambahan dianggap produk lain).
      if (candidates.length > 1) {
        const shortest = Math.min(...candidates.map((c) => c.namaProduk.length));
        const picked = candidates.filter((c) => c.namaProduk.length === shortest);
        if (picked.length === 1) candidates = picked;
      }
      if (candidates.length > 1) {
        report.ambiguous.push(`${row.nama} -> ${candidates.map((c) => c.namaProduk).join(" | ")}`);
        continue;
      }
      if (candidates.length === 1) {
        const doc = candidates[0];
        const pajak = Number(doc.persenPajak) || 12;
        const set = {
          hargaProduk,
          hargaPartner,
          hargaSetelahPajak: Math.round(hargaProduk * (1 + pajak / 100)),
          hargaUpdatedAt: stamp,
          updatedAt: stamp,
          ...(tkdn ? { tkdnBmp: tkdn } : {}),
        };
        const entry = {
          tanggal: stamp,
          hargaSebelum: Number(doc.hargaProduk) || 0,
          hargaSesudah: hargaProduk,
          partnerSebelum: Number(doc.hargaPartner) || 0,
          partnerSesudah: hargaPartner,
          user: USER,
        };
        report.update.push({ id: doc._id, label: `${doc.namaProduk}  [${row.nama}]  ${entry.hargaSebelum} -> ${hargaProduk} | partner ${entry.partnerSebelum} -> ${hargaPartner}`, set, entry });
        continue;
      }
      const brand = brandOf(row.nama);
      const tpl = templates[brand] ?? {};
      const hargaSetelahPajak = Math.round(hargaProduk * 1.12);
      report.create.push({
        label: `${row.nama}  (${row.subKategori}) ${hargaProduk} / partner ${hargaPartner}`,
        doc: {
          namaProduk: row.nama,
          kategori: "Main Product + Lainnya",
          subKategori: row.subKategori,
          merek: brand,
          jenisProduk: "Barang",
          statusPreOrder: "Ready Stock",
          isPreOrder: false,
          durasiPreOrder: 0,
          hargaProduk,
          hargaModal: 0,
          hargaPartner,
          linkMabel: "",
          linkArdit: "",
          labaKotor: hargaProduk,
          labaBersih: hargaProduk,
          persenMargin: hargaProduk > 0 ? 100 : 0,
          pajak: "PPN",
          persenPajak: 12,
          hargaSetelahPajak,
          minimumPembelian: 1,
          jumlahStok: 0,
          satuanProduk: "Unit",
          tanggalMasukKatalog: stamp.slice(0, 10),
          riwayatStok: [],
          terjual: 0,
          tkdnBmp: tkdn ?? 0,
          nilaiTkdn: 0,
          nilaiBmp: 0,
          pemilikSertifikat: "-",
          jenisLabel: tpl.jenisLabel ?? "PDN",
          jenisPenyedia: tpl.jenisPenyedia ?? "UMKK",
          namaPenyedia: tpl.namaPenyedia ?? "ARDIT SOLUSI NUSANTARA",
          namaPic: "-",
          noHpPic: "-",
          namaPicPenyedia: "-",
          noHpPicPenyedia: "-",
          lokasiPenyedia: tpl.lokasiPenyedia ?? "-",
          dikirimDari: tpl.dikirimDari ?? "-",
          kodeKbki: tpl.kodeKbki ?? "-",
          sku: `PL26-${matchKey(row.nama).toUpperCase().slice(0, 24)}`,
          spesifikasiProduk: row.spesifikasi || row.nama,
          garansi: "-",
          beratProduk: "-",
          dimensiProduk: "-",
          kelengkapanProduk: "-",
          deskripsi: "",
          fotoUtama: "",
          fotoLainnya: [],
          fotoKeys: [],
          videoUrl: "",
          klasifikasiPdn: "Lokal",
          lokasiProduksi: "Diproduksi di seluruh Indonesia",
          tenagaKerja: "Dibuat oleh seluruh tenaga kerja Indonesia di dalam negeri",
          bahanBaku: "Seluruh bahan baku dalam negeri",
          sertifikatSni: "Tidak ada",
          nomorSni: "",
          varian: [],
          hargaGrosir: [],
          layananTambahan: [],
          spesifikasiDetail: {},
          strukturHarga: "Harga Satuan",
          sertifikatTelekomunikasi: "",
          ramahLingkungan: "",
          statusDraf: false,
          hargaUpdatedAt: stamp,
          importSource: SOURCE,
          createdAt: stamp,
        },
      });
    }

    const section = (title, items, pick) => {
      console.log(`\n== ${title} (${items.length}) ==`);
      for (const item of items) console.log(`- ${pick(item)}`);
    };
    section("DIPERBARUI (produk lama cocok)", report.update, (x) => x.label);
    section("DIBUAT BARU", report.create, (x) => x.label);
    section("RAGU (dilewati)", report.ambiguous, (x) => x);

    if (publish) {
      const ids = report.update.map((u) => u.id);
      const result = await col.updateMany({ _id: { $in: ids }, statusDraf: true }, { $set: { statusDraf: false, updatedAt: stamp } });
      return console.log(`\nDipublikasikan: ${result.modifiedCount} dari ${ids.length} produk price list (sisanya sudah publik).`);
    }

    if (!apply) return console.log("\n[uji] tidak ada yang ditulis. Tambahkan --apply untuk menjalankan.");

    for (const u of report.update) {
      await col.updateOne({ _id: u.id }, { $set: u.set, $push: { riwayatHarga: { $each: [u.entry], $position: 0 } } });
    }
    for (const c of report.create) {
      // sku tetap unik bila skrip dijalankan ulang.
      await col.updateOne({ sku: c.doc.sku }, { $setOnInsert: c.doc }, { upsert: true });
    }
    console.log(`\nSelesai: ${report.update.length} diperbarui, ${report.create.length} dibuat/diabaikan bila sudah ada.`);
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
