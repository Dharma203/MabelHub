import { claimantIds } from "@/lib/qms-notifications";

describe("claimantIds", () => {
  it("mengumpulkan Admin Specialist dari klaim dan pemimpin pengerjaan tanpa duplikat", () => {
    expect(
      claimantIds({ claims: { MEUBELAIR: { userId: "a1" }, ELEKTRONIK_OFFICE: { userId: "a2" }, MAIN_PRODUCT: { userId: "a1" } }, takenByAdminId: "a2" }),
    ).toEqual(["a1", "a2"]);
  });
  it("kosong bila belum ada yang mengambil", () => {
    expect(claimantIds({})).toEqual([]);
  });
});
