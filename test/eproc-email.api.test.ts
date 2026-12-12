/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { POST as submitRequest } from "@/app/api/e-procurement/requests/route";
import { GET, PUT } from "@/app/api/settings/email/route";
import { buildNewRequestEmail, notifyNewRequest } from "@/lib/eproc-email";
import type { Db } from "mongodb";

let fake: FakeDb;
let role = "SUPERADMIN";
let configured = true;
const mockSend = jest.fn();
const mockAfter: Array<() => unknown> = [];

jest.mock("next/server", () => ({
  ...jest.requireActual("next/server"),
  after: (task: () => unknown) => mockAfter.push(task),
}));

jest.mock("@/lib/mailer", () => ({
  isMailConfigured: () => configured,
  sendMail: (mail: unknown) => mockSend(mail),
}));

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => ({ ok: true, session: { userId: "x", role: "SALES", username: "rina", fullName: "Rina" } }),
  assertSuperadmin: () =>
    role === "SUPERADMIN"
      ? { ok: true, session: { userId: "x", fullName: "Super" } }
      : { ok: false, status: 403, error: "FORBIDDEN" },
}));

const request = {
  requestId: "REQ-1",
  requestor: "Rina",
  pemohon: "PT <A>",
  items: [
    { merek: "TV 50", subKategori: "Televisi", qty: 2 },
    { merek: "Kertas A4", subKategori: "ATK", qty: 10 },
  ],
};

const specialist = (name: string, categories: string[], extra: object = {}) => ({
  role: "ADMIN_SPECIALIST",
  fullName: name,
  email: `${name.toLowerCase()}@contoh.test`,
  specialistCategories: categories,
  ...extra,
});

beforeEach(() => {
  role = "SUPERADMIN";
  configured = true;
  mockSend.mockReset().mockResolvedValue(undefined);
  mockAfter.length = 0;
  fake = createFakeDb({
    app_settings: [{ key: "eproc_email", enabled: true }],
    category_mappings: [
      { subKategoriKey: "televisi", group: "ELEKTRONIK", aktif: true },
      { subKategoriKey: "atk", group: "ATK", aktif: true },
      { subKategoriKey: "meja", group: "MEUBEL", aktif: true },
    ],
    users: [
      specialist("Tono", ["ELEKTRONIK"]),
      specialist("Ani", ["ATK"]),
      specialist("Meli", ["MEUBEL"]),
      specialist("Nonaktif", ["ATK"], { isActive: false }),
      { role: "ADMIN", fullName: "Admin", email: "admin@contoh.test", specialistCategories: ["ATK"] },
    ],
  });
});

const notify = () => notifyNewRequest(fake.db() as unknown as Db, request);
const sent = () => mockSend.mock.calls.map(([mail]) => mail as { to: string; text: string });

describe("notifyNewRequest", () => {
  it("mengirim ke admin aktif kategori terkait, berisi barang kategorinya saja", async () => {
    await notify();

    expect(sent().map((m) => m.to).sort()).toEqual(["ani@contoh.test", "tono@contoh.test"]);
    const tono = sent().find((m) => m.to.startsWith("tono"))!;
    expect(tono.text).toContain("TV 50");
    expect(tono.text).not.toContain("Kertas A4");
    expect(fake.data.eproc_history[0].action).toBe("Email request baru terkirim ke 2 dari 2 admin");
  });

  it("tidak mengirim bila dinonaktifkan", async () => {
    fake.data.app_settings[0].enabled = false;
    await notify();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("mencatat admin yang gagal dikirimi tanpa melempar error", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockSend.mockRejectedValueOnce(new Error("SMTP mati"));
    await expect(notify()).resolves.toBeUndefined();
    expect(fake.data.eproc_history[0].action).toContain("1 dari 2 admin; gagal:");
  });
});

it("request baru tetap tersimpan saat SMTP gagal, email dikirim setelah respons", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockSend.mockRejectedValue(new Error("SMTP mati"));
  const deadline = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const res = await submitRequest(
    new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({
        header: { requestor: "Rina", pemohon: "PT A", segmen: "RING 4::B2B", deadline },
        items: request.items,
      }),
    }),
  );

  expect(res.status).toBe(201);
  expect(mockSend).not.toHaveBeenCalled();
  await Promise.all(mockAfter.map((task) => task()));
  expect(mockSend).toHaveBeenCalledTimes(2);
  expect(fake.data.eproc_requests).toHaveLength(1);
});

it("subjek memuat pemohon dan nomor, total dihitung dari pagu x qty", () => {
  const items = [{ merek: "TV 50", qty: 3, paguPerItem: 1_000_000 }];
  const { subject, text } = buildNewRequestEmail({ ...request, tanggalSubmit: "2026-12-11T01:48:00Z" }, items, "");
  expect(subject).toBe("New_E-Procurement: PT <A> (REQ-1)");
  expect(text).toContain("Total Pagu: Rp 3.000.000");
  expect(text).toContain("Waktu Pengajuan: 11 Desember 2026, 08:48 WIB");
});

it("isian pengguna di-escape pada HTML email", () => {
  const { html } = buildNewRequestEmail(request, request.items, "https://app.contoh.test/");
  expect(html).not.toContain("<A>");
  expect(html).toContain("https://app.contoh.test/e-procurement-response/REQ-1?open=1");
});

describe("/api/settings/email", () => {
  const put = (enabled: unknown) =>
    PUT(new Request("http://localhost", { method: "PUT", body: JSON.stringify({ enabled }) }));
  const get = async () => (await (await GET(new Request("http://localhost"))).json()).data;

  it("menyimpan toggle", async () => {
    expect((await put(false)).status).toBe(200);
    expect(await get()).toMatchObject({ enabled: false, configured: true });
  });

  it("menolak nilai bukan boolean dan aktivasi tanpa SMTP", async () => {
    expect((await put("ya")).status).toBe(400);
    configured = false;
    expect((await put(true)).status).toBe(409);
  });

  it("hanya untuk Superadmin", async () => {
    role = "ADMIN";
    expect((await put(false)).status).toBe(403);
    expect(fake.data.app_settings[0].enabled).toBe(true);
  });
});
