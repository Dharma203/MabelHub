/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { POST } from "@/app/api/katalog-produk/route";
import { PUT } from "@/app/api/katalog-produk/[id]/route";
import { GET as photo } from "@/app/api/katalog-produk/photo/route";
import { POST as saveProposal } from "@/app/api/e-procurement/proposals/route";
import { signUpload } from "@/lib/eproc-photos";
import { catalogPhotoUrl } from "@/lib/katalog-photos";

let fake: FakeDb;
const ADMIN = "d".repeat(24);
const OTHER = "b".repeat(24);
const PRODUCT = "e".repeat(24);
let session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));
jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => ({ ok: true, session }),
  assertRole: () => ({ ok: true, session }),
}));
jest.mock("@/lib/specialist-scope", () => ({
  specialistScope: async () => ({ groups: null, subKategori: null, backupRules: [], activeSpecialistIds: [] }),
}));
const getSignedUrl = jest.fn(async (key: string) => ({ url: `https://s3.example/${key}?sig=1`, expiresAt: Date.now() + 3_600_000 }));
jest.mock("@/lib/storage", () => ({ getStorage: () => ({ getSignedUrl }) }));

const KEYS = {
  fotoKey: "e-procurement/2026/12/22222222-2222-2222-2222-222222222222.webp",
  thumbKey: "e-procurement/2026/12/22222222-2222-2222-2222-222222222222_thumb.webp",
};
const json = (method: string, payload?: unknown, url = "http://localhost") =>
  new Request(url, { method, body: payload ? JSON.stringify(payload) : undefined });
const upload = (userId = ADMIN) => ({ ...KEYS, token: signUpload(KEYS, userId) });
const product = { namaProduk: "Meja Kerja", kategori: "Furniture" };

beforeEach(() => {
  process.env.JWT_SECRET = "rahasia-uji";
  getSignedUrl.mockClear();
  session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
  fake = createFakeDb({
    users: [{ _id: ADMIN, fullName: "Admin", role: "ADMIN" }],
    katalog_produk: [],
    eproc_requests: [],
  });
});

const seedProduct = () =>
  fake.data.katalog_produk.push({
    _id: PRODUCT,
    ...product,
    fotoUtama: catalogPhotoUrl(KEYS.fotoKey),
    fotoLainnya: [],
    fotoKeys: [KEYS],
  });

describe("foto katalog di storage", () => {
  it("POST menyimpan key dan URL penyaji, bukan Base64", async () => {
    const res = await POST(json("POST", { ...product, fotos: [upload()] }));
    expect(res.status).toBe(201);
    const [doc] = fake.data.katalog_produk;
    expect(doc.fotoUtama).toBe(catalogPhotoUrl(KEYS.fotoKey));
    expect(doc.fotoLainnya).toEqual([]);
    expect(doc.fotoKeys).toEqual([KEYS]);
  });

  it("POST tanpa foto memakai gambar bawaan dan tanpa key", async () => {
    await POST(json("POST", product));
    const [doc] = fake.data.katalog_produk;
    expect(doc.fotoUtama).toMatch(/^https:\/\/images\.unsplash\.com/);
    expect(doc.fotoKeys).toEqual([]);
  });

  it("menolak token milik user lain dan Base64", async () => {
    const stolen = await POST(json("POST", { ...product, fotos: [upload(OTHER)] }));
    expect(stolen.status).toBe(400);
    const base64 = await POST(json("POST", { ...product, fotos: [{ url: "data:image/png;base64,aGVsbG8=" }] }));
    expect(base64.status).toBe(400);
    expect(fake.data.katalog_produk).toHaveLength(0);
  });

  it("PUT mengganti foto lewat fotos dan mengabaikan fotoUtama dari klien", async () => {
    seedProduct();
    const id = PRODUCT;
    const second = { ...KEYS, fotoKey: KEYS.fotoKey.replace("2222", "3333"), thumbKey: KEYS.thumbKey.replace("2222", "3333") };
    const res = await PUT(
      json("PUT", {
        fotoUtama: "data:image/png;base64,aGVsbG8=",
        fotos: [{ url: catalogPhotoUrl(KEYS.fotoKey) }, { ...second, token: signUpload(second, ADMIN) }],
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(res.status).toBe(200);
    const doc = fake.data.katalog_produk[0];
    expect(doc.fotoUtama).toBe(catalogPhotoUrl(KEYS.fotoKey));
    expect(doc.fotoLainnya).toEqual([catalogPhotoUrl(second.fotoKey)]);
    expect(doc.fotoKeys).toEqual([KEYS, second]);
  });

  it("PUT tanpa fotos tidak menyentuh foto", async () => {
    seedProduct();
    const id = PRODUCT;
    await PUT(json("PUT", { namaProduk: "Meja Baru", fotoKeys: [] }), { params: Promise.resolve({ id }) });
    const doc = fake.data.katalog_produk[0];
    expect(doc.namaProduk).toBe("Meja Baru");
    expect(doc.fotoKeys).toEqual([KEYS]);
  });

  it("produk baru boleh memakai foto yang sudah ada di katalog (salin produk)", async () => {
    await POST(json("POST", { ...product, fotos: [upload()] }));
    const res = await POST(json("POST", { namaProduk: "Salinan", kategori: "Furniture", fotos: [{ url: catalogPhotoUrl(KEYS.fotoKey) }] }));
    expect(res.status).toBe(201);
    expect(fake.data.katalog_produk[1].fotoKeys).toEqual([KEYS]);
  });

  it("foto tidak dikenal di katalog ditolak", async () => {
    const res = await POST(json("POST", { ...product, fotos: [{ url: catalogPhotoUrl("e-procurement/2026/12/x.webp") }] }));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/katalog-produk/photo", () => {
  beforeEach(async () => {
    await POST(json("POST", { ...product, fotos: [upload()] }));
  });
  const get = (query: string) => photo(json("GET", undefined, `http://localhost/p?${query}`));

  it("mengarahkan ke signed URL foto penuh atau thumbnail", async () => {
    const full = await get(`key=${encodeURIComponent(KEYS.fotoKey)}&size=full`);
    expect(full.status).toBe(302);
    expect(full.headers.get("Location")).toBe(`https://s3.example/${KEYS.fotoKey}?sig=1`);
    const thumb = await get(`key=${encodeURIComponent(KEYS.fotoKey)}&size=thumb`);
    expect(thumb.headers.get("Location")).toBe(`https://s3.example/${KEYS.thumbKey}?sig=1`);
  });

  it("proxy=1 mengembalikan bytes gambar lewat server, bukan redirect", async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn(async () => new Response("img", { headers: { "content-type": "image/webp" } })) as typeof fetch;
    try {
      const res = await get(`key=${encodeURIComponent(KEYS.fotoKey)}&size=full&proxy=1`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(await res.text()).toBe("img");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("404 untuk key yang bukan milik produk", async () => {
    expect((await get("key=e-procurement/2026/12/lain.webp&size=full")).status).toBe(404);
    expect(getSignedUrl).not.toHaveBeenCalled();
  });
});

describe("foto katalog pada usulan sales", () => {
  const body = (items: object[]) => ({
    perusahaan: "mabel",
    segmen: "B2B",
    pemohon: "PT Contoh",
    tanggalSurat: "2026-07-17",
    items,
  });
  const line = { id: "1", nama: "Meja", qty: 1, harga: 2000, uom: "Unit", statusStok: "Ready" };

  beforeEach(() => {
    fake.data.katalog_produk.push({
      _id: PRODUCT,
      namaProduk: "Meja",
      hargaProduk: 3000,
      hargaPartner: 1000,
      fotoUtama: catalogPhotoUrl(KEYS.fotoKey),
      fotoKeys: [KEYS],
    });
    session = { userId: ADMIN, role: "ADMIN", username: "admin", fullName: "Admin" };
  });

  it("item katalog menyimpan foto produk lewat penyaji usulan; klien tidak bisa mengisinya", async () => {
    const res = await saveProposal(
      json("POST", body([{ ...line, produkId: PRODUCT, foto: { url: "http://x/evil.png", caption: "" } }])),
    );
    expect(res.status).toBe(201);
    const { data } = await res.json();
    const [item] = fake.data.eproc_requests.find((d) => d.requestId === data.requestId)!.usulanSales.items;
    expect(item.foto).toEqual({
      url: `/api/e-procurement/proposals/${data.requestId}/photo?key=${encodeURIComponent(KEYS.fotoKey)}&size=full`,
      caption: "",
      ...KEYS,
    });
  });

  it("produk manual tanpa produkId tidak mendapat foto katalog", async () => {
    const res = await saveProposal(json("POST", body([line])));
    const { data } = await res.json();
    const [item] = fake.data.eproc_requests.find((d) => d.requestId === data.requestId)!.usulanSales.items;
    expect(item.foto).toBeUndefined();
  });
});
