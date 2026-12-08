import { formatSegmen } from "./segmen";

describe("formatSegmen", () => {
  it("memisahkan segmen dan ring", () => {
    expect(formatSegmen("RING 1::Meubelair")).toBe("Meubelair · RING 1");
  });

  it("nilai tanpa prefix dibiarkan apa adanya", () => {
    expect(formatSegmen("Meubelair")).toBe("Meubelair");
  });

  it("kosong jadi '-'", () => {
    expect(formatSegmen("")).toBe("-");
    expect(formatSegmen(null)).toBe("-");
  });
});
