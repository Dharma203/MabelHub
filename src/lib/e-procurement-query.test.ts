import {
  DEFAULT_SORT,
  DELAY_MS,
  buildEProcListFilter,
  buildEProcSort,
  derivedSortStage,
  parseEProcListParams,
} from "./e-procurement-query";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./contract-query";

const sp = (qs: string) => new URLSearchParams(qs);
const NOW = Date.UTC(2026, 11, 8, 3, 0, 0); // 2026-12-08 10:00 WIB

function clausesOf(filter: Record<string, unknown>): Record<string, unknown>[] {
  const and = filter.$and;
  return Array.isArray(and) ? (and as Record<string, unknown>[]) : [filter];
}

describe("parseEProcListParams", () => {
  it("request yang dipegang admin kategori lain tetap terlihat; sort default tanggalSubmit desc", () => {
    const params = parseEProcListParams(sp(""));
    const filter = buildEProcListFilter(params, NOW, ["LAPTOP/NOTEBOOK"]);
    expect(JSON.stringify(filter)).not.toContain("takenByAdminId");
    expect(params.page).toBe(1);
    expect(params.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(params.sort).toEqual(DEFAULT_SORT);
    expect(params.sort).toEqual({ key: "tanggalSubmit", dir: "desc" });
  });

  it("default filter kategori: request hanya dari sub-kategori admin", () => {
    const params = parseEProcListParams(sp(""));
    expect(clausesOf(buildEProcListFilter(params, NOW, ["LAPTOP/NOTEBOOK"]))).toContainEqual({
      "items.subKategori": { $in: ["LAPTOP/NOTEBOOK"] },
    });
    // Admin khusus tanpa sub-kategori terpetakan tidak melihat apa pun.
    expect(clausesOf(buildEProcListFilter(params, NOW, []))).toContainEqual({
      "items.subKategori": { $in: [] },
    });
    // null = tanpa batasan (SUPERADMIN/ADMIN).
    expect(JSON.stringify(buildEProcListFilter(params, NOW, null))).not.toContain(
      "items.subKategori",
    );
  });

  it("multi-nilai dipisah koma: trim, buang kosong, dedupe", () => {
    const params = parseEProcListParams(
      sp("segmen=RING%201%3A%3AA,RING%201%3A%3AA,,%20RING%202%3A%3AB%20&lokasi=Jakarta"),
    );
    expect(params.segmen).toEqual(["RING 1::A", "RING 2::B"]);
    expect(params.lokasi).toEqual(["Jakarta"]);
    expect(params.pemohon).toEqual([]);
  });

  it("page/pageSize di-clamp dan input ngawur jatuh ke default", () => {
    expect(parseEProcListParams(sp("page=0")).page).toBe(1);
    expect(parseEProcListParams(sp("pageSize=99999")).pageSize).toBe(MAX_PAGE_SIZE);
    expect(parseEProcListParams(sp("page=abc&pageSize=xyz"))).toEqual({
      ...parseEProcListParams(sp("")),
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("sort tidak dikenal diabaikan, arah selain desc jadi asc", () => {
    expect(parseEProcListParams(sp("sort=totalQty&dir=desc")).sort).toEqual({ key: "totalQty", dir: "desc" });
    expect(parseEProcListParams(sp("sort=namaHacker")).sort.key).toBe(DEFAULT_SORT.key);
    expect(parseEProcListParams(sp("sort=requestId&dir=turun")).sort.dir).toBe("asc");
  });

  it("tanggal tidak valid dibuang", () => {
    const params = parseEProcListParams(sp("dateFrom=2026-02-31&dateTo=2026-12-08"));
    expect(params.dateFrom).toBe("");
    expect(params.dateTo).toBe("2026-12-08");
  });
});

describe("buildEProcListFilter", () => {
  it("pencarian memakai regex ter-escape pada semua kolom teks", () => {
    const filter = buildEProcListFilter(parseEProcListParams(sp("q=a.b")), NOW);
    const search = clausesOf(filter).find(
      (c) =>
        "$or" in c &&
        (c.$or as Record<string, unknown>[]).some((k) => "requestId" in k),
    ) as { $or: Record<string, RegExp>[] };
    expect(search.$or.map((c) => Object.keys(c)[0])).toEqual([
      "requestId",
      "requestor",
      "pemohon",
      "lokasi",
      "segmen",
    ]);
    expect(search.$or[0].requestId.test("a.b")).toBe(true);
    expect(search.$or[0].requestId.test("axb")).toBe(false);
  });

  it("filter multi-pilih memakai $in per kolom", () => {
    const filter = buildEProcListFilter(
      parseEProcListParams(sp("pemohon=PT%20A,PT%20B&requestor=Rina")),
      NOW,
    );
    expect(clausesOf(filter)).toContainEqual({ pemohon: { $in: ["PT A", "PT B"] } });
    expect(clausesOf(filter)).toContainEqual({ requestor: { $in: ["Rina"] } });
  });

  it("filter status menerima status daftar (termasuk Done), case-insensitive", () => {
    const params = parseEProcListParams(sp("status=drafting,HOLD,Done,ngawur"));
    expect(params.status).toEqual(["Drafting", "Hold", "Done"]);

    const filter = buildEProcListFilter(params, NOW);
    expect(clausesOf(filter)).toContainEqual({
      $or: [
        { statusUsulan: { $regex: "^Drafting$", $options: "i" } },
        { statusUsulan: { $regex: "^Hold$", $options: "i" } },
        { statusUsulan: { $regex: "^Done$", $options: "i" } },
      ],
    });
  });

  it("filter Masuk ikut mencakup dokumen lama tanpa statusUsulan", () => {
    const filter = buildEProcListFilter(parseEProcListParams(sp("status=Masuk")), NOW);
    expect(clausesOf(filter)).toContainEqual({
      $or: [
        { statusUsulan: { $regex: "^Masuk$", $options: "i" } },
        { statusUsulan: { $exists: false } },
      ],
    });
  });

  it("keterlambatan membandingkan batas 3 hari", () => {
    const batas = new Date(NOW - DELAY_MS).toISOString();

    const late = buildEProcListFilter(parseEProcListParams(sp("keterlambatan=terlambat")), NOW);
    expect(clausesOf(late)).toContainEqual({ tanggalSubmit: { $lt: batas } });

    const normal = buildEProcListFilter(parseEProcListParams(sp("keterlambatan=normal")), NOW);
    expect(clausesOf(normal)).toContainEqual({ $nor: [{ tanggalSubmit: { $lt: batas } }] });
  });

  it("rentang tanggal masuk dihitung per hari WIB, tanggal akhir eksklusif", () => {
    const filter = buildEProcListFilter(
      parseEProcListParams(sp("dateFrom=2026-12-01&dateTo=2026-12-08")),
      NOW,
    );
    const clauses = clausesOf(filter);
    expect(clauses).toContainEqual({ tanggalSubmit: { $gte: "2026-11-30T17:00:00.000Z" } });
    expect(clauses).toContainEqual({ tanggalSubmit: { $lt: "2026-12-08T17:00:00.000Z" } });
  });
});

describe("buildEProcSort", () => {
  it("kolom dokumen diurutkan langsung dengan requestId sebagai tie-breaker", () => {
    expect(buildEProcSort({ key: "requestor", dir: "asc" })).toEqual({
      spec: { requestor: 1, requestId: 1 },
      derivedField: null,
    });
    // requestId tidak boleh jadi tie-breaker kedua: arah urutannya akan tertimpa.
    expect(buildEProcSort({ key: "requestId", dir: "desc" }).spec).toEqual({ requestId: -1 });
    expect(buildEProcSort({ key: "tanggalSubmit", dir: "desc" }).spec).toEqual({
      tanggalSubmit: -1,
      requestId: 1,
    });
  });

  it("kolom turunan mengembalikan field aggregation yang dipakai sort", () => {
    const qty = buildEProcSort({ key: "totalQty", dir: "desc" });
    expect(qty.derivedField).toBe("__totalQty");
    expect(qty.spec).toEqual({ __totalQty: -1, requestId: 1 });

    const barang = buildEProcSort({ key: "itemCount", dir: "asc" });
    expect(barang.derivedField).toBe("__itemCount");
    expect(barang.spec).toEqual({ __itemCount: 1, requestId: 1 });
  });

  it("stage turunan: itemCount = jumlah item, totalQty = jumlah qty yang bisa dikonversi", () => {
    expect(derivedSortStage("__itemCount")).toEqual({
      $addFields: { __itemCount: { $size: { $ifNull: ["$items", []] } } },
    });
    const qtyStage = JSON.stringify(derivedSortStage("__totalQty"));
    expect(qtyStage).toContain("$sum");
    expect(qtyStage).toContain("$$it.qty");
    expect(qtyStage).toContain('"onError":0');
  });
});

describe("filter tipe", () => {
  const filterFor = (query: string) => JSON.stringify(buildEProcListFilter(parseEProcListParams(sp(query)), NOW));

  it("memisahkan usulan sales dan request biasa", () => {
    expect(filterFor("tipe=usulan")).toContain('"usulanSales":{"$exists":true}');
    expect(filterFor("tipe=request")).toContain('"usulanSales":{"$exists":false}');
  });

  it("tidak menyaring bila kosong, keduanya, atau nilai asing", () => {
    for (const query of ["", "tipe=request,usulan", "tipe=ngawur"]) {
      expect(filterFor(query)).not.toContain("usulanSales");
    }
  });
});

describe("filter status akhir", () => {
  it("menyaring beberapa status akhir sekaligus", () => {
    const params = parseEProcListParams(new URLSearchParams("statusAkhir=TERBIT BAST,RILIS KONTRAK"));
    expect(buildEProcListFilter(params)).toEqual({
      $and: [{}, { statusAkhir: { $in: ["TERBIT BAST", "RILIS KONTRAK"] } }],
    });
  });
});
