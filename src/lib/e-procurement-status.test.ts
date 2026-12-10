import {
  ACTIVE_STATUSES,
  canTransition,
  elapsedHours,
  formatElapsedHours,
  isClosed,
  normalizeStatus,
  statusTone,
} from "./e-procurement-status";

describe("normalizeStatus", () => {
  it("menyamakan penulisan dan menganggap dokumen tanpa status sebagai Masuk", () => {
    expect(normalizeStatus("drafting")).toBe("Drafting");
    expect(normalizeStatus("  HOLD ")).toBe("Hold");
    expect(normalizeStatus("masuk")).toBe("Masuk");
    expect(normalizeStatus(undefined)).toBe("Masuk");
    expect(normalizeStatus("")).toBe("Masuk");
  });

  it("nilai lama/asing dibiarkan agar data usang tetap terbaca", () => {
    expect(normalizeStatus("Proses")).toBe("Proses");
    expect(statusTone("Proses")).toBe(statusTone("Drafting"));
  });

  it("status yang masih berjalan: Masuk, Drafting, Hold", () => {
    expect(ACTIVE_STATUSES).toEqual(["Masuk", "Drafting", "Hold"]);
    expect(isClosed("done")).toBe(true);
    expect(isClosed("CANCEL")).toBe(true);
    expect(isClosed("Drafting")).toBe(false);
    expect(isClosed(undefined)).toBe(false);
  });
});

describe("canTransition", () => {
  it("Masuk hanya bisa jadi Drafting atau Cancel", () => {
    expect(canTransition("Masuk", "Drafting")).toBe(true);
    expect(canTransition("Masuk", "Cancel")).toBe(true);
    expect(canTransition("Masuk", "Hold")).toBe(false);
    expect(canTransition("Masuk", "Done")).toBe(false);
  });

  it("Drafting bisa Hold, Done, Cancel, dan tetap Drafting", () => {
    expect(canTransition("Drafting", "Hold")).toBe(true);
    expect(canTransition("Drafting", "Done")).toBe(true);
    expect(canTransition("Drafting", "Cancel")).toBe(true);
    expect(canTransition("Drafting", "Drafting")).toBe(true);
  });

  it("Hold bisa dilanjutkan ke Drafting", () => {
    expect(canTransition("Hold", "Drafting")).toBe(true);
    expect(canTransition("Hold", "Cancel")).toBe(true);
  });

  it("status lama Proses dari admin-response diperlakukan seperti Drafting", () => {
    expect(canTransition("Proses", "Drafting")).toBe(true);
    expect(canTransition("Proses", "Hold")).toBe(true);
    expect(canTransition("Proses", "Done")).toBe(true);
    expect(statusTone("Proses")).toBe(statusTone("Drafting"));
  });

  it("Done dan Cancel bersifat final", () => {
    for (const target of ["Drafting", "Hold", "Cancel", "Done"]) {
      expect(canTransition("Done", target)).toBe(false);
      expect(canTransition("Cancel", target)).toBe(false);
    }
  });
});

describe("durasi drafting", () => {
  const now = Date.UTC(2026, 11, 9, 10, 0, 0);

  it("menghitung jam penuh sejak open pertama", () => {
    expect(elapsedHours(new Date(now - 27 * 3_600_000), now)).toBe(27);
    expect(elapsedHours(now - 59 * 60_000, now)).toBe(0);
    expect(elapsedHours(null, now)).toBeNull();
    expect(elapsedHours("bukan tanggal", now)).toBeNull();
  });

  it("label jam: < 1 jam untuk menit awal, lalu jumlah jam", () => {
    expect(formatElapsedHours(null, now)).toBe("—");
    expect(formatElapsedHours(new Date(now - 30 * 60_000), now)).toBe("< 1 jam");
    expect(formatElapsedHours(new Date(now - 3 * 3_600_000), now)).toBe("3 jam");
    expect(formatElapsedHours(new Date(now - 50 * 3_600_000), now)).toBe("50 jam");
  });

  it("jam tidak pernah negatif walau jam mesin client mundur", () => {
    expect(elapsedHours(new Date(now + 3_600_000), now)).toBe(0);
  });
});
