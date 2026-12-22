import { doneTimelinessByMonth, type QmsTask } from "./qms-tasks";

const task = (assigned: string, done: string): QmsTask =>
  ({ status: "Done", assignedDate: assigned, updatedAt: null, items: [{ tanggalDone: done }] }) as unknown as QmsTask;

describe("doneTimelinessByMonth", () => {
  it("memisahkan tiga kelompok per bulan selesai", () => {
    const r = doneTimelinessByMonth([
      task("2026-11-02T08:00:00Z", "2026-11-02T20:00:00Z"),
      task("2026-11-02T08:00:00Z", "2026-11-04T07:00:00Z"),
      task("2026-11-02T08:00:00Z", "2026-11-09T08:00:00Z"),
      { ...task("2026-12-01T00:00:00Z", "x"), items: [], updatedAt: "2026-12-01T01:00:00Z" },
      task("2026-11-02T08:00:00Z", "2026-11-05T08:00:00Z"),
    ], 2026);
    expect(r).toHaveLength(12);
    expect(r[10]).toMatchObject({ label: "Nov", onTime: 1, late: 1, veryLate: 2 });
    expect(r[11]).toMatchObject({ label: "Des", onTime: 1 });
  });
});
