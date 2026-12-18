/** @jest-environment node */
import { leaderSalesMayCall } from "@/lib/leader-sales";
import { assertRole } from "@/lib/auth-server";
import { getMenuByRole, MENU_SECTIONS } from "@/lib/menu";
import { canAccessQmsPath } from "@/lib/qms-access";
import { getQmsMenu } from "@/app/qms/qms-menu";

process.env.JWT_SECRET ??= "test-secret";

describe("Leader Sales: hanya lihat, kecuali E-Procurement dan Usulan Sales", () => {
  it("semua baca lolos", () => {
    expect(leaderSalesMayCall("GET", "/api/users")).toBe(true);
    expect(leaderSalesMayCall("GET", "/api/e-procurement/requests")).toBe(true);
  });

  it("tulis hanya di E-Procurement (buat/revisi/foto) dan Usulan Sales", () => {
    expect(leaderSalesMayCall("POST", "/api/e-procurement/requests")).toBe(true);
    expect(leaderSalesMayCall("PUT", "/api/e-procurement/requests/REQ-1")).toBe(true);
    expect(leaderSalesMayCall("POST", "/api/e-procurement/proposals")).toBe(true);
    expect(leaderSalesMayCall("PUT", "/api/e-procurement/proposals/REQ-1")).toBe(true);
    expect(leaderSalesMayCall("POST", "/api/uploads/e-procurement")).toBe(true);
  });

  it("menolak tulis lain, termasuk approval, status, dan hapus", () => {
    for (const [m, p] of [
      ["PATCH", "/api/e-procurement/requests/REQ-1/approval"],
      ["POST", "/api/e-procurement/requests/REQ-1/status"],
      ["PUT", "/api/e-procurement/requests/REQ-1/admin-response"],
      ["POST", "/api/e-procurement/requests/REQ-1/quotations"],
      ["DELETE", "/api/e-procurement/proposals/REQ-1"],
      ["POST", "/api/users"],
      ["PUT", "/api/supplier/abc"],
      ["POST", "/api/teams"],
      ["POST", "/api/visits"],
    ] as const) {
      expect([m, p, leaderSalesMayCall(m, p)]).toEqual([m, p, false]);
    }
  });

  it("assertRole meloloskan GET tetapi tidak tulis untuk Leader Sales", async () => {
    const { signSession } = await import("@/lib/jwt");
    const token = signSession({ userId: "u", role: "LEADER_SALES", username: "a", fullName: "A" } as never);
    const req = (method: string) => new Request("http://x", { method, headers: { cookie: `session=${token}` } });
    expect(assertRole(req("GET"), ["SUPERADMIN"]).ok).toBe(true);
    expect(assertRole(req("POST"), ["SUPERADMIN"]).ok).toBe(false);
  });

  it("melihat semua menu portal; menu QMS hanya dashboard, pengajuan, katalog, dan aktivitas", () => {
    const all = MENU_SECTIONS.flatMap((s) => s.items).length;
    expect(getMenuByRole("LEADER_SALES").flatMap((s) => s.items)).toHaveLength(all);
    const hrefs = getQmsMenu("LEADER_SALES").flatMap((g) => g.items.map((i) => i.href));
    expect(hrefs).toEqual(["/qms", "/qms/sales/eproc", "/qms/catalog", "/qms/activity", "/qms/notifications", "/qms/sales/usulan"]);
  });

  it("Leader Specialist tetap memakai hak Leader lama", () => {
    expect(canAccessQmsPath("LEADER_SPECIALIST", "/qms/leader/approval-usulan")).toBe(true);
    expect(canAccessQmsPath("LEADER_SPECIALIST", "/qms/new-task")).toBe(false);
    expect(getMenuByRole("LEADER_SPECIALIST").flatMap((s) => s.items).length).toBeLessThan(MENU_SECTIONS.flatMap((s) => s.items).length);
  });
});
