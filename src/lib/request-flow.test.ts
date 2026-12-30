import { requestFlow } from "./request-flow";

const states = (row: Parameters<typeof requestFlow>[0]) => requestFlow(row).map((s) => s.state);
const item = (statusBarangAdmin?: string, statusApprovalItem?: string, kategori = "A") => ({ statusBarangAdmin, statusApprovalItem, kategori });

describe("requestFlow", () => {
  it("baru masuk, belum ada yang mengambil", () => {
    expect(states({ statusUsulan: "Masuk", items: [item()] })).toEqual(["done", "todo", "todo", "todo"]);
  });
  it("satu kartu per Admin Specialist", () => {
    const steps = requestFlow({
      statusUsulan: "Drafting",
      claims: [{ group: "A", fullName: "Ani" }, { group: "B", fullName: "Budi" }, { group: "C", fullName: "Ani" }],
      items: [item("Done"), item("Progress", "", "B"), item("Done", "", "C"), item(undefined, undefined, "D")],
    });
    expect(steps.filter((s) => s.stage === 1).map((s) => [s.pic, s.state, s.details.length])).toEqual([
      ["Ani", "done", 2],
      ["Budi", "active", 1],
      ["Belum diambil", "todo", 1],
    ]);
  });
  it("revisi dari leader kembali ke specialist", () => {
    expect(states({ statusAkhir: "REVISI", claims: [{ group: "A", fullName: "Ani" }], items: [item("Revisi", "Revisi")] })).toEqual(["done", "active", "hold", "todo"]);
  });
  it("SPH dirilis, PIC Leader Specialist", () => {
    const steps = requestFlow({ statusUsulan: "Done", statusAkhir: "RILIS SPH", items: [item("Done", "Approve")] }, { leaders: ["Lia"], candidates: {} });
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "done"]);
    expect(steps.slice(2).map((s) => s.pic)).toEqual(["Lia", "Lia"]);
  });
  it("belum diambil menyebut calon PIC", () => {
    const steps = requestFlow({ items: [item()] }, { leaders: [], candidates: { A: ["Ani", "Budi"] } });
    expect(steps[1].pic).toBe("Belum diambil (Ani, Budi)");
  });
  it("dibatalkan", () => {
    expect(states({ statusUsulan: "Cancel", items: [item()] })).toEqual(["done", "stopped", "stopped", "todo"]);
  });
});
