/** @jest-environment node */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";
import { PATCH } from "@/app/api/e-procurement/requests/[requestId]/approval/route";

let fake: FakeDb;
let session = { userId: "adm", role: "ADMIN", username: "adm", fullName: "Admin" };

jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => fake.db() }),
  getDbName: () => "test",
}));

jest.mock("@/lib/auth-server", () => ({
  assertRole: (_req: Request, roles: string[]) =>
    roles.includes(session.role) ? { ok: true, session } : { ok: false, status: 403, error: "FORBIDDEN" },
}));

const as = (role: string, userId = "adm") => {
  session = { userId, role, username: userId, fullName: userId };
};

const patch = (body: unknown, requestId = "R-1") =>
  PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ requestId }),
  });

const item = { id: "a", paguPerItem: 2000, hargaTayang: "1500", realisasiPengajuan: 3, catatanAdminItem: " ok " };

beforeEach(() => {
  as("ADMIN");
  fake = createFakeDb({
    teams: [{ leaderId: "lead", memberIds: ["sales1"] }],
    users: [],
    notifications: [],
    eproc_history: [],
    eproc_requests: [
      {
        requestId: "R-1",
        statusUsulan: "Done",
        createdBy: { userId: "sales1" },
        items: [
          { id: "a", merek: "TV", qty: 3, paguPerItem: 1000, statusBarangAdmin: "Done" },
          { id: "b", merek: "Meja", paguPerItem: 500 },
        ],
        usulanSales: {
          noSurat: "001",
          revisi: 0,
          sales: { userId: "sales1", fullName: "Sales" },
          items: [{ id: "p1", nama: "TV", qty: 3, harga: 1000, opsi: "utama" }],
        },
      },
    ],
  });
});

const saved = () => fake.data.eproc_requests[0];

it("menyimpan isian barang tanpa mengubah status atau barang lain", async () => {
  expect((await patch({ item })).status).toBe(200);

  expect(saved().items[0]).toMatchObject({
    paguPerItem: 2000,
    hargaTayang: 1500,
    realisasiPengajuan: 3,
    catatanAdminItem: "ok",
    qty: 3,
    statusBarangAdmin: "Done",
  });
  expect(saved().items[1].paguPerItem).toBe(500);
  expect(saved().statusUsulan).toBe("Done");
  expect(fake.data.eproc_history[0].action).toContain("Pagu per item 1.000 -> 2.000");
});

it("mengubah harga penawaran sebagai revisi usulan", async () => {
  expect((await patch({ offers: [{ id: "p1", harga: 900 }] })).status).toBe(200);
  expect(saved().usulanSales).toMatchObject({ revisi: 1, items: [{ id: "p1", harga: 900 }] });
});

it("menolak angka tidak valid dan barang tak dikenal", async () => {
  expect((await patch({ item: { ...item, paguPerItem: -1 } })).status).toBe(400);
  expect((await patch({ offers: [{ id: "p1", harga: 0 }] })).status).toBe(400);
  expect((await patch({ item: { ...item, id: "x" } })).status).toBe(404);
  expect((await patch({ item }, "R-9")).status).toBe(404);
});

it("Leader hanya untuk request timnya; role lain ditolak", async () => {
  as("LEADER_SPECIALIST", "lead");
  expect((await patch({ item })).status).toBe(200);
  as("LEADER_SPECIALIST", "leader-lain");
  expect((await patch({ item })).status).toBe(403);
  as("SALES", "sales1");
  expect((await patch({ item })).status).toBe(403);
});

it("Leader mengisi status akhir tanpa menunggu semua barang Done", async () => {
  as("LEADER_SPECIALIST", "lead");
  expect((await patch({ statusAkhir: "ngawur" })).status).toBe(400);
  expect((await patch({ statusAkhir: "RILIS SPH" })).status).toBe(200);
  expect(saved().statusAkhir).toBe("RILIS SPH");
  expect(fake.data.eproc_history[0].action).toBe("Status akhir: - -> RILIS SPH");
});

it("RILIS SPH ditolak 409 selama belum ada barang Done", async () => {
  fake.data.eproc_requests[0].items.forEach((it: { statusBarangAdmin?: string }) => delete it.statusBarangAdmin);
  as("LEADER_SPECIALIST", "lead");
  const res = await patch({ statusAkhir: "RILIS SPH" });
  expect(res.status).toBe(409);
  expect(saved().statusAkhir).toBeUndefined();
  expect(saved().sphReleasedAt).toBeUndefined();
});

it("feedback barang: hanya Leader Specialist/Superadmin yang boleh mengisi", async () => {
  const withFeedback = { ...item, feedbackLeader: " Cek ulang spek " };
  as("ADMIN");
  expect((await patch({ item: withFeedback })).status).toBe(403);
  expect(saved().items[0].feedbackLeader).toBeUndefined();

  as("LEADER_SPECIALIST", "lead");
  expect((await patch({ item: withFeedback })).status).toBe(200);
  expect(saved().items[0].feedbackLeader).toBe("Cek ulang spek");

  // Role lain yang tidak mengirim feedback tidak menghapusnya.
  as("ADMIN");
  expect((await patch({ item })).status).toBe(200);
  expect(saved().items[0].feedbackLeader).toBe("Cek ulang spek");
});

describe("status approval barang", () => {
  const two = () => {
    fake.data.eproc_requests[0].items = [
      { id: "a", merek: "TV", qty: 3, statusBarangAdmin: "Done" },
      { id: "b", merek: "Meja", qty: 1, statusBarangAdmin: "Done" },
    ];
  };
  const approve = (id: string, status: string, extra: Record<string, unknown> = {}) =>
    patch({ item: { ...item, id, statusApprovalItem: status, ...extra } });

  it("Revisi wajib feedback", async () => {
    as("LEADER_SPECIALIST", "lead");
    two();
    expect((await approve("a", "Revisi")).status).toBe(400);
    expect((await approve("a", "Revisi", { feedbackLeader: "Ganti merek" })).status).toBe(200);
    expect(saved().items[0]).toMatchObject({ statusApprovalItem: "Revisi", feedbackLeader: "Ganti merek" });
  });

  it("keluar dari Revisi mengembalikan status barang ke Done", async () => {
    as("LEADER_SPECIALIST", "lead");
    two();
    await approve("a", "Revisi", { feedbackLeader: "Ganti merek" });
    expect(saved().items[0].statusBarangAdmin).toBe("Revisi");
    expect((await approve("a", "Approve", { feedbackLeader: "Ganti merek" })).status).toBe(200);
    expect(saved().items[0]).toMatchObject({ statusApprovalItem: "Approve", statusBarangAdmin: "Done" });
  });

  it("status akhir otomatis mengikuti status approval semua barang", async () => {
    as("LEADER_SPECIALIST", "lead");
    two();
    await approve("a", "Approve");
    expect(saved().statusAkhir).toBe("PARTIAL SPH");
    const res = await approve("b", "Approve");
    expect((await res.json()).data.statusAkhir).toBe("RILIS SPH");
    expect(saved().statusAkhir).toBe("RILIS SPH");
    await approve("b", "Hold");
    expect(saved().statusAkhir).toBe("PARTIAL SPH");
    await approve("a", "Hold");
    expect(saved().statusAkhir).toBe("HOLD");
  });
});

it("Leader Specialist bisa mengoreksi data Admin Spesialisasi", async () => {
  as("LEADER_SPECIALIST", "lead");
  const res = await patch({
    item: { ...item, merekAdmin: " Axioo ", spesifikasiAdmin: "RAM 16", linkInaprocAdmin: "https://a.id", linkEcomAdmin: "https://b.id", hargaTayangAdmin: 2500 },
  });
  expect(res.status).toBe(200);
  expect(saved().items[0]).toMatchObject({ merekAdmin: "Axioo", spesifikasiAdmin: "RAM 16", linkInaprocAdmin: "https://a.id", linkEcomAdmin: "https://b.id", hargaTayangAdmin: 2500 });
  expect((await patch({ item: { ...item, linkEcomAdmin: "bukan-url" } })).status).toBe(400);
});

it("menyimpan ongkir tanpa menyentuh isian lain, dan menolak angka negatif", async () => {
  const bad = await patch({ ongkir: [{ id: "a", ongkir: -1 }] });
  expect(bad.status).toBe(400);
  const res = await patch({ ongkir: [{ id: "a", ongkir: 5000 }] });
  expect(res.status).toBe(200);
  expect((await res.json()).data.items).toEqual([{ id: "a", ongkir: 5000 }]);
});
