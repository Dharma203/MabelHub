/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { DELETE, GET, POST } from "@/app/api/mpms/[id]/dokumen/route";
import { documentRecap } from "@/lib/procurement";

let fake: FakeDb;
let role = "ADMIN_PROCUREMENT";
const put = jest.fn(async () => undefined);
const remove = jest.fn(async () => undefined);

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, allowed: string[]) =>
    allowed.includes(role)
      ? { ok: true, session: { userId: "u1", role, fullName: "Ani" } }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));
jest.mock("@/lib/storage", () => ({
  getStorage: () => ({ put, delete: remove, getSignedUrl: async (key: string) => ({ url: `https://s3.example/${key}` }) }),
}));

const ID = "a".repeat(24);
const context = { params: Promise.resolve({ id: ID }) };
const pdf = (name = "kontrak.pdf", content = "%PDF-1.4 isi") => new File([content], name, { type: "application/pdf" });
const saved = () => fake.data.procurements?.[0]?.dokumen ?? [];

function save(fields: Record<string, string | File>) {
  const body = new FormData();
  for (const [name, value] of Object.entries({ jenis: "Kontrak", ...fields })) body.set(name, value);
  return POST(new Request("http://localhost", { method: "POST", body }), context);
}
const url = (docId: string) => new Request(`http://localhost?docId=${docId}`);

beforeEach(() => {
  role = "ADMIN_PROCUREMENT";
  put.mockClear();
  remove.mockClear();
  fake = createFakeDb({ procurements: [{ _id: ID, status: "BATAL", items: [], history: [], version: 1 }] });
});

describe("dokumen kontrak MPMS", () => {
  it("menyimpan scan dan data arsip, lalu file bisa dibuka", async () => {
    const res = await save({ nomor: "K-01", file: pdf(), dokumenFisik: "ya", penanggungJawab: "Budi", tanggalDiterima: "2026-12-28" });
    expect(res.status).toBe(200);
    const [doc] = saved();
    expect(doc).toMatchObject({ nomor: "K-01", dokumenFisik: true, penanggungJawab: "Budi", file: { name: "kontrak.pdf", contentType: "application/pdf" } });
    expect(put).toHaveBeenCalledWith(doc.file.key, expect.any(Buffer), "application/pdf");
    const open = await GET(url(doc.docId), context);
    expect(open.headers.get("location")).toBe(`https://s3.example/${doc.file.key}`);
  });

  it("boleh hanya dokumen fisik, tanpa scan", async () => {
    expect((await save({ dokumenFisik: "ya" })).status).toBe(200);
    expect(saved()[0].dokumenFisik).toBe(true);
    expect(saved()[0].file).toBeNull();
    expect(put).not.toHaveBeenCalled();
  });

  it("berstatus belum arsip secara bawaan dan tidak menyimpan keterangan arsip", async () => {
    await save({ file: pdf(), penanggungJawab: "Budi" });
    expect(saved()[0]).toMatchObject({ dokumenFisik: false, penanggungJawab: "" });
  });

  it("menerima semua jenis dokumen proyek", async () => {
    const kinds = ["Tagihan Pembayaran", "Faktur Pajak", "Invoice", "BAST", "Jaminan Pelaksanaan", "Surat Jalan", "Kontrak", "Garansi Bank"];
    for (const jenis of kinds) expect((await save({ jenis, file: pdf() })).status).toBe(200);
    expect(saved().map((d: { jenis: string }) => d.jenis)).toEqual(kinds);
  });

  it.each([
    [{}],
    [{ file: pdf("a.pdf", "bukan pdf") }],
    [{ file: pdf(), jenis: "Faktur" }],
    [{ file: pdf(), dokumenFisik: "ya", tanggalDiterima: "2026-02-30" }],
  ])("menolak input tidak valid %#", async (fields) => {
    expect((await save(fields)).status).toBe(400);
    expect(saved()).toHaveLength(0);
    expect(put).not.toHaveBeenCalled();
  });

  it("mempertahankan file saat diubah, menolak unggah ulang, lalu menghapus beserta file-nya", async () => {
    await save({ file: pdf() });
    const { docId, file } = saved()[0];
    expect((await save({ docId, dokumenFisik: "ya" })).status).toBe(200);
    expect(saved()[0].file.key).toBe(file.key);

    expect((await save({ docId, file: pdf("baru.pdf") })).status).toBe(409);
    expect(put).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();

    expect((await DELETE(url(docId), context)).status).toBe(200);
    expect(saved()).toHaveLength(0);
    expect(remove).toHaveBeenLastCalledWith(file.key);
  });

  it("hanya menerima satu dokumen per jenis, kecuali Kontrak dan Lainnya", async () => {
    await save({ jenis: "Invoice", file: pdf() });
    await save({ jenis: "BAST", file: pdf() });
    expect((await save({ jenis: "Invoice", file: pdf() })).status).toBe(409);
    expect((await save({ docId: saved()[1].docId, jenis: "Invoice" })).status).toBe(409);
    for (const jenis of ["Lainnya", "Lainnya", "Kontrak", "Kontrak"]) expect((await save({ jenis, file: pdf() })).status).toBe(200);
    expect(saved()).toHaveLength(6);
    expect(put).toHaveBeenCalledTimes(6);
  });

  it("menolak role lain", async () => {
    role = "SALES";
    expect((await save({ file: pdf() })).status).toBe(403);
    expect((await GET(url("x"), context)).status).toBe(403);
    expect((await DELETE(url("x"), context)).status).toBe(403);
  });
});

describe("documentRecap", () => {
  it("menghitung file scan dan arsip fisik terpisah, hanya untuk 8 slot", () => {
    const [scan, physical] = documentRecap([
      { jenis: "Invoice", file: {}, dokumenFisik: false },
      { jenis: "BAST", file: null, dokumenFisik: true },
      { jenis: "Lainnya", file: {}, dokumenFisik: true },
    ]);
    expect(scan.missing).toHaveLength(7);
    expect(scan.done).toEqual(["Invoice"]);
    expect(scan.missing).toContain("BAST");
    expect(physical.missing).toHaveLength(7);
    expect(physical.done).toEqual(["BAST"]);
  });
});
