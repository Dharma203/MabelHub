/** @jest-environment node */
import { createFakeDb } from "./helpers/fake-mongo";

const [SALES, LEADER_SALES, SPECIALIST, OTHER] = ["1", "2", "3", "4"].map((c) => c.repeat(24));

let fake: ReturnType<typeof createFakeDb>;
const sendMail = jest.fn().mockResolvedValue(undefined);
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: Promise.resolve({ db: () => fake }), getDbName: () => "test" }));
jest.mock("@/lib/mailer", () => ({ isMailConfigured: () => true, sendMail: (m: unknown) => sendMail(m) }));
jest.mock("@/lib/auth-server", () => ({
  assertRole: () => ({ ok: true, session: { userId: SALES, role: "SALES", username: "hary", fullName: "Hary" } }),
}));

import { POST } from "@/app/api/e-procurement/proposals/[requestId]/email/route";

it("email SPH Mandiri hanya ke Sales pemilik dan Leader Sales timnya", async () => {
  delete process.env.APP_URL;
  fake = createFakeDb({
    users: [
      { _id: SALES, fullName: "Hary", role: "SALES", email: "sales@x.id" },
      { _id: LEADER_SALES, fullName: "Lia", role: "LEADER_SALES", email: "leader@x.id" },
      { _id: SPECIALIST, fullName: "Arie", role: "LEADER_SPECIALIST", email: "spec@x.id" },
      { _id: OTHER, fullName: "Sinta", role: "LEADER_SALES", email: "lain@x.id" },
    ],
    teams: [
      { leaderId: LEADER_SALES, memberIds: [SALES] },
      { leaderId: SPECIALIST, memberIds: [SALES] },
    ],
    eproc_requests: [
      {
        requestId: "R-1",
        usulanSales: {
          noSurat: "1/SPH", perusahaan: "mabel", pemohon: "PT A", sales: { userId: SALES, fullName: "Hary" },
          items: [{ id: "a", nama: "Meja", qty: 2, harga: 500, uom: "Unit", opsi: "utama", statusStok: "Ready", lampiran: [] }],
        },
      },
    ],
  });
  const form = new FormData();
  form.append("file", new Blob(["%PDF"]), "sph.pdf");
  const res = await POST(new Request("http://localhost", { method: "POST", body: form }), { params: Promise.resolve({ requestId: "R-1" }) });
  expect(await res.json()).toEqual({ data: { sent: 2, total: 2, failed: 0 } });
  expect(sendMail.mock.calls.map(([m]) => m.to).sort()).toEqual(["leader@x.id", "sales@x.id"]);
  expect(sendMail.mock.calls[0][0].subject).toBe("SPH_Mandiri: PT A (1/SPH)");
});
