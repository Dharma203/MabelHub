/** @jest-environment node */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { mkdtemp, readFile, rm } from "fs/promises";
import os from "os";
import path from "path";
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

// S3 palsu: tidak ada jaringan, hanya mencatat perintah.
const mockSend = jest.fn(async (_command: any) => ({}));
let mockSigned = 0;
jest.mock("@aws-sdk/client-s3", () => {
  const command = (type: string) =>
    class {
      type = type;
      constructor(public input: any) {}
    };
  return {
    S3Client: class {
      send = (c: any) => mockSend(c);
    },
    PutObjectCommand: command("put"),
    GetObjectCommand: command("get"),
    DeleteObjectCommand: command("delete"),
  };
});
jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: async (_c: unknown, cmd: any) =>
    `https://b2.test/${cmd.input.Key}?signature=${++mockSigned}`,
}));

let fake: FakeDb;
// Email request baru dikirim lewat after(); di luar request scope tidak perlu dijalankan.
jest.mock("next/server", () => ({ ...jest.requireActual("next/server"), after: () => undefined }));

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

let mockSession: any;
const mockGate = () =>
  mockSession
    ? { ok: true, session: mockSession }
    : { ok: false, status: 401, error: "UNAUTHORIZED" };
jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => mockGate(),
  assertRole: () => mockGate(),
}));

process.env.JWT_SECRET = "rahasia-tes";
process.env.STORAGE_DRIVER = "s3";
for (const name of ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) {
  process.env[name] = "tes";
}

import { POST as upload } from "../src/app/api/uploads/e-procurement/route";
import { GET as photo } from "../src/app/api/e-procurement/requests/[requestId]/photo/route";
import { GET as brandPhotos, PUT as putBrandPhoto } from "../src/app/api/e-procurement/requests/[requestId]/brand-photos/route";
import { PUT as revise } from "../src/app/api/e-procurement/requests/[requestId]/route";
import { GET as list, POST as create } from "../src/app/api/e-procurement/requests/route";

const webp = (size = 64) => {
  const bytes = Buffer.alloc(size);
  bytes.write("RIFF", 0);
  bytes.write("WEBP", 8);
  return new Blob([bytes], { type: "image/webp" });
};

const uploadRequest = (foto: Blob, thumb: Blob = webp()) => {
  const form = new FormData();
  form.append("foto", foto, "a.webp");
  form.append("thumb", thumb, "b.webp");
  return new Request("http://localhost/api/uploads/e-procurement", { method: "POST", body: form });
};

const doUpload = async () => (await (await upload(uploadRequest(webp()))).json()).data;

const ctx = (requestId: string) => ({ params: Promise.resolve({ requestId }) });
const get = (query = "") => new Request(`http://localhost/x${query}`);
const sent = (type: string) =>
  mockSend.mock.calls.map(([c]) => c).filter((c) => c.type === type).map((c) => c.input);

const deadline = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
const body = (extra: object) =>
  new Request("http://localhost/x", {
    method: "PUT",
    body: JSON.stringify({
      header: {
        requestor: "Sales",
        pemohon: "Dinas",
        segmen: "Satker",
        klpd: "Kementerian X",
        statusRing: "RING 1",
        deadline,
      },
      items: [{ id: "1", merek: "Daikin", kategori: "MAIN_PRODUCT_DAN_LAINNYA", subKategori: "AC", qty: 1 }],
      ...extra,
    }),
  });

beforeEach(() => {
  mockSend.mockClear();
  mockSession = { userId: "sales-1", role: "SALES", fullName: "Sales", username: "sales" };
  fake = createFakeDb({
    eproc_requests: [
      {
        requestId: "LAMA",
        items: [],
        createdBy: { userId: "sales-1" },
        brandPhotos: {
          daikin: "/api/uploads/e-procurement/lama-daikin.png",
          sharp: "data:image/png;base64,aGVsbG8=",
        },
      },
    ],
  });
});

describe("upload", () => {
  it("menyimpan foto dan thumbnail dengan Cache-Control, mengembalikan key", async () => {
    const res = await upload(uploadRequest(webp()));
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data.fotoKey).toMatch(/^e-procurement\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.webp$/);
    expect(data.thumbKey).toBe(data.fotoKey.replace(".webp", "_thumb.webp"));
    expect(sent("put")).toEqual([
      expect.objectContaining({ Key: data.fotoKey, CacheControl: "private, max-age=3600" }),
      expect.objectContaining({ Key: data.thumbKey, ContentType: "image/webp" }),
    ]);
  });

  it("menolak file bukan gambar walau tipenya mengaku gambar", async () => {
    const palsu = new Blob(["<html>bukan gambar</html>"], { type: "image/webp" });
    expect((await upload(uploadRequest(palsu))).status).toBe(400);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("menolak foto lebih dari 2 MB", async () => {
    expect((await upload(uploadRequest(webp(2 * 1024 * 1024 + 1)))).status).toBe(413);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("menolak tanpa login", async () => {
    mockSession = null;
    expect((await upload(uploadRequest(webp()))).status).toBe(401);
  });
});

describe("request dan penyajian foto", () => {
  const withPhoto = async () => {
    const uploaded = await doUpload();
    const res = await create(body({ brandPhotoUploads: { daikin: uploaded } }));
    expect(res.status).toBe(201);
    const { data } = await res.json();
    return { uploaded, data };
  };

  it("request baru menyimpan key, bukan URL", async () => {
    const { uploaded, data } = await withPhoto();
    const saved = fake.data.eproc_requests.at(-1);
    expect(saved.brandPhotoKeys).toEqual({
      daikin: { fotoKey: uploaded.fotoKey, thumbKey: uploaded.thumbKey },
    });
    expect(data.brandThumbs.daikin).toContain("size=thumb");
  });

  it("redirect ke signed URL yang sama selama masih berlaku, tanpa membaca object", async () => {
    const { data } = await withPhoto();
    mockSend.mockClear();
    const open = () => photo(get("?brand=daikin&size=thumb"), ctx(data.requestId));
    const first = await open();
    const second = await open();
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toContain("_thumb.webp");
    expect(second.headers.get("location")).toBe(first.headers.get("location"));
    expect(first.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("tanpa login atau bukan pemilik tidak mendapat signed URL", async () => {
    const { data } = await withPhoto();
    mockSession = null;
    const anonim = await photo(get("?brand=daikin"), ctx(data.requestId));
    expect(anonim.status).toBe(401);
    expect(anonim.headers.get("location")).toBeNull();
    mockSession = { userId: "sales-2", role: "SALES" };
    expect((await photo(get("?brand=daikin"), ctx(data.requestId))).status).toBe(403);
  });

  it("menolak key yang diunggah user lain", async () => {
    const uploaded = await doUpload();
    mockSession = { ...mockSession, userId: "sales-2" };
    expect((await create(body({ brandPhotoUploads: { daikin: uploaded } }))).status).toBe(400);
  });

  it("data lama (path lokal dan Base64) tetap tampil", async () => {
    const json = await (await brandPhotos(get(), ctx("LAMA"))).json();
    expect(json.brandPhotos).toEqual({
      daikin: "/api/uploads/e-procurement/lama-daikin.png",
      sharp: "data:image/png;base64,aGVsbG8=",
    });
    expect(json.brandThumbs).toEqual(json.brandPhotos);
  });

  it("API daftar tidak mengirim data foto apa pun", async () => {
    await withPhoto();
    const json = await (await list(get("?mode=all"))).json();
    expect(json.data).toHaveLength(2);
    expect(JSON.stringify(json)).not.toMatch(/brandPhoto|base64|e-procurement\/\d{4}/);
  });

  it("mengganti foto menghapus object lama; mempertahankan foto tidak menghapus apa pun", async () => {
    const { uploaded, data } = await withPhoto();
    mockSend.mockClear();

    const keep = await revise(body({ brandPhotos: data.brandPhotos }), ctx(data.requestId));
    expect(keep.status).toBe(200);
    expect(sent("delete")).toEqual([]);

    const next = await doUpload();
    const res = await revise(body({ brandPhotos: {}, brandPhotoUploads: { daikin: next } }), ctx(data.requestId));
    expect(res.status).toBe(200);
    expect(sent("delete").map((i) => i.Key)).toEqual([uploaded.fotoKey, uploaded.thumbKey]);
    expect(fake.data.eproc_requests.at(-1).brandPhotoKeys.daikin.fotoKey).toBe(next.fotoKey);
  });
});

describe("foto Admin Spesialisasi", () => {
  it("disimpan terpisah dari foto Sales dan tidak muncul di daftar", async () => {
    const sales = await doUpload();
    const res = await create(body({ brandPhotoUploads: { daikin: sales } }));
    const { data } = await res.json();

    mockSession = { userId: "root", role: "SUPERADMIN", fullName: "Root", username: "root" };
    const admin = await doUpload();
    const put = await putBrandPhoto(
      new Request("http://localhost/x", { method: "PUT", body: JSON.stringify({ brand: "daikin", upload: admin, scope: "admin" }) }),
      ctx(data.requestId),
    );
    expect(put.status).toBe(200);
    const json = await put.json();
    expect(json.adminThumbs.daikin).toContain("scope=admin");
    expect(json.brandThumbs.daikin).not.toContain("scope=admin");

    const saved = fake.data.eproc_requests.at(-1);
    expect(saved.brandPhotoKeys.daikin.fotoKey).toBe(sales.fotoKey);
    expect(saved.adminPhotoKeys.daikin.fotoKey).toBe(admin.fotoKey);
    expect(JSON.stringify(await (await list(get("?mode=all"))).json())).not.toMatch(/adminPhoto/);
  });
});

describe("konfigurasi", () => {
  const fresh = () => {
    let mod!: typeof import("../src/lib/storage");
    jest.isolateModules(() => {
      mod = jest.requireActual("../src/lib/storage");
    });
    return mod;
  };

  it("s3 dengan variabel kosong memberi error yang menyebut namanya", () => {
    const value = process.env.S3_BUCKET;
    process.env.S3_BUCKET = "";
    expect(() => fresh().getStorage()).toThrow("S3_BUCKET");
    process.env.S3_BUCKET = value;
  });

  it("driver local menyimpan ke UPLOAD_DIR dan menolak key di luar folder", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "foto-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.UPLOAD_DIR = dir;
    try {
      const storage = fresh().getStorage();
      await storage.put("e-procurement/a.webp", Buffer.from("isi"), "image/webp");
      expect(await readFile(path.join(dir, "e-procurement/a.webp"), "utf8")).toBe("isi");
      await expect(storage.put("../luar.webp", Buffer.from("x"), "image/webp")).rejects.toThrow();
      await storage.delete("e-procurement/a.webp");
      await expect(readFile(path.join(dir, "e-procurement/a.webp"))).rejects.toThrow();
    } finally {
      process.env.STORAGE_DRIVER = "s3";
      await rm(dir, { recursive: true, force: true });
    }
  });
});
