/**
 * @jest-environment node
 */
import { createFakeDb, type FakeDb } from "./helpers/fake-mongo";

const mockGate = { ok: true as const, session: { userId: "u1", role: "ADMIN", username: "admin", fullName: "Admin" } };
jest.mock("@/lib/auth-server", () => ({ assertLoggedIn: () => mockGate }));
jest.mock("@/lib/eproc-email", () => ({ notifyNewRequest: async () => undefined }));
jest.mock("next/server", () => ({ ...jest.requireActual("next/server"), after: () => undefined }));

const mockHolder: { client: unknown } = { client: undefined };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
      return Promise.resolve(mockHolder.client).then(res, rej);
    },
  },
  getDbName: () => "test",
}));

import * as list from "../src/app/api/e-procurement/requests/route";
import * as single from "../src/app/api/e-procurement/requests/[requestId]/route";

let fake: FakeDb;
beforeEach(() => {
  fake = createFakeDb({ eproc_requests: [] });
  mockHolder.client = { db: fake.db };
});

const payload = (bendera: string) =>
  JSON.stringify({
    header: {
      requestor: "Rina",
      pemohon: "Dinas A",
      segmen: "Satker A",
      klpd: "Kementerian A",
      statusRing: "RING 1",
      deadline: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      bendera,
    },
    items: [],
  });

it("bendera tersimpan, dimuat lagi untuk revisi, dan perubahannya tercatat", async () => {
  const created = await list.POST(new Request("http://localhost", { method: "POST", body: payload(" PT SATU ") }));
  expect(created.status).toBe(201);
  const { requestId } = fake.data.eproc_requests[0];
  const ctx = { params: Promise.resolve({ requestId }) };

  const loaded = await (await single.GET(new Request("http://localhost"), ctx)).json();
  expect(loaded.data.header.bendera).toBe("PT SATU");

  const updated = await single.PUT(new Request("http://localhost", { method: "PUT", body: payload("PT DUA") }), ctx);
  expect(updated.status).toBe(200);
  expect(fake.data.eproc_requests[0].bendera).toBe("PT DUA");
  expect(fake.data.eproc_requests[0].history[0].details).toContain('Bendera: "PT SATU" -> "PT DUA"');
});
