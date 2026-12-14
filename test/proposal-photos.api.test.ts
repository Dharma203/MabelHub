/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { POST } from "@/app/api/e-procurement/proposals/route";
import { PUT } from "@/app/api/e-procurement/proposals/[requestId]/route";
import { GET as photo } from "@/app/api/e-procurement/proposals/[requestId]/photo/route";
import { signUpload } from "@/lib/eproc-photos";

let fake: FakeDb;
const SALES = "a".repeat(24);
const OTHER = "b".repeat(24);
let session = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };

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

const getSignedUrl = jest.fn(async (key: string) => ({
  url: `https://s3.example/${key}?sig=1`,
  expiresAt: Date.now() + 3_600_000,
}));
jest.mock("@/lib/storage", () => ({ getStorage: () => ({ getSignedUrl }) }));

const KEYS = {
  fotoKey: "e-procurement/2026/12/11111111-1111-1111-1111-111111111111.webp",
  thumbKey: "e-procurement/2026/12/11111111-1111-1111-1111-111111111111_thumb.webp",
};
const item = { id: "1", nama: "Meja", qty: 2, harga: 1000, uom: "Unit", statusStok: "Ready" };
const withImage = (image: object) => ({
  perusahaan: "mabel",
  segmen: "B2B",
  pemohon: "PT Contoh",
  tanggalSurat: "2026-07-17",
  lokasiGambar: "lampiran",
  items: [{ ...item, lampiran: [image] }],
});

const request = (method: string, payload?: unknown, url = "http://localhost") =>
  new Request(url, { method, body: payload ? JSON.stringify(payload) : undefined });
const context = (requestId: string) => ({ params: Promise.resolve({ requestId }) });

beforeEach(() => {
  process.env.JWT_SECRET = "rahasia-uji";
  getSignedUrl.mockClear();
  session = { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" };
  fake = createFakeDb({ users: [{ _id: SALES, fullName: "Hary", role: "SALES", salesCode: "HRY" }], eproc_requests: [] });
});

async function createWithImage() {
  const token = signUpload(KEYS, SALES);
  const res = await POST(request("POST", withImage({ url: "blob:x", caption: "Depan", ...KEYS, token })));
  const json = await res.json().catch(() => ({}));
  return { res, json, requestId: json.data?.requestId as string };
}

describe("gambar usulan di storage", () => {
  it("menyimpan key dan URL penyaji buatan server, tanpa token", async () => {
    const { res, requestId } = await createWithImage();
    expect(res.status).toBe(201);
    const stored = fake.data.eproc_requests.find((d) => d.requestId === requestId)!;
    const [image] = stored.usulanSales.items[0].lampiran;
    expect(image).toEqual({
      url: `/api/e-procurement/proposals/${requestId}/photo?key=${encodeURIComponent(KEYS.fotoKey)}&size=full`,
      caption: "Depan",
      ...KEYS,
    });
  });

  it("menolak token milik user lain", async () => {
    const token = signUpload(KEYS, OTHER);
    const res = await POST(request("POST", withImage({ url: "blob:x", caption: "", ...KEYS, token })));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/gambar tidak valid/);
    expect(fake.data.eproc_requests).toHaveLength(0);
  });

  it("menolak key tanpa token yang belum pernah ada di usulan", async () => {
    const res = await POST(request("POST", withImage({ url: "blob:x", caption: "", ...KEYS })));
    expect(res.status).toBe(400);
  });

  it("revisi mempertahankan gambar lama tanpa token", async () => {
    const { requestId } = await createWithImage();
    const res = await PUT(request("PUT", withImage({ url: "x", caption: "Baru", ...KEYS })), context(requestId));
    expect(res.status).toBe(200);
    const stored = fake.data.eproc_requests.find((d) => d.requestId === requestId)!;
    expect(stored.usulanSales.items[0].lampiran[0]).toMatchObject({ caption: "Baru", ...KEYS });
  });
});

describe("GET /api/e-procurement/proposals/[requestId]/photo", () => {
  it("mengarahkan ke signed URL foto penuh atau thumbnail", async () => {
    const { requestId } = await createWithImage();
    const full = await photo(
      request("GET", undefined, `http://localhost/p?key=${encodeURIComponent(KEYS.fotoKey)}&size=full`),
      context(requestId),
    );
    expect(full.status).toBe(302);
    expect(full.headers.get("Location")).toBe(`https://s3.example/${KEYS.fotoKey}?sig=1`);

    const thumb = await photo(
      request("GET", undefined, `http://localhost/p?key=${encodeURIComponent(KEYS.fotoKey)}&size=thumb`),
      context(requestId),
    );
    expect(thumb.headers.get("Location")).toBe(`https://s3.example/${KEYS.thumbKey}?sig=1`);
  });

  it("404 untuk key yang bukan milik usulan", async () => {
    const { requestId } = await createWithImage();
    const res = await photo(
      request("GET", undefined, "http://localhost/p?key=e-procurement/2026/12/lain.webp&size=full"),
      context(requestId),
    );
    expect(res.status).toBe(404);
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("proxy=1 meneruskan byte gambar dari storage", async () => {
    const { requestId } = await createWithImage();
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response("bytes", { headers: { "content-type": "image/webp" } }));
    const res = await photo(
      request("GET", undefined, `http://localhost/p?key=${encodeURIComponent(KEYS.fotoKey)}&size=full&proxy=1`),
      context(requestId),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/webp");
    expect(await res.text()).toBe("bytes");
    fetchMock.mockRestore();
  });
});
