/** @jest-environment node */
import { ROLES } from "@/lib/roles";
import { can, rolesFor } from "@/lib/permissions";

let role = "SALES";
jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: () => ({ ok: true, session: { userId: "u1", role, username: "u1", fullName: "U1" } }),
}));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: Promise.reject(new Error("DB tidak boleh disentuh")), getDbName: () => "test" }));
jest.mock("@/lib/eproc-email", () => ({ notifyNewRequest: async () => undefined }));

import { POST as createRequest } from "@/app/api/e-procurement/requests/route";
import { PUT as adminResponse } from "@/app/api/e-procurement/requests/[requestId]/admin-response/route";

const ctx = { params: Promise.resolve({ requestId: "R-1" }) };
const body = (b: unknown) => ({ method: "POST", body: JSON.stringify(b) });

describe("gerbang role di route memakai peta PERMISSIONS", () => {
  it.each(ROLES)("POST request: %s", async (r) => {
    role = r;
    // Header kosong: lolos gerbang -> 400 validasi; tertolak gerbang -> 403. DB tidak tersentuh.
    const res = await createRequest(new Request("http://localhost", body({ header: {}, items: [] })));
    expect(res.status).toBe(can("request.create", r) ? 400 : 403);
  });

  it.each(ROLES)("admin-response: %s", async (r) => {
    role = r;
    const allowed = can("request.adminResponse", r);
    if (allowed) return; // lolos gerbang langsung menyentuh DB; sudah diuji di admin-response.api.test.ts
    const res = await adminResponse(new Request("http://localhost", { method: "PUT", body: "{}" }), ctx);
    expect(res.status).toBe(403);
  });

  it("peta tidak kosong untuk aksi yang dipakai route", () => {
    expect(rolesFor("request.create").length).toBeGreaterThan(0);
  });
});
