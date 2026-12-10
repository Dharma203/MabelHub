import { getPageWindow, pageRange } from "./pagination";

describe("getPageWindow", () => {
  it("semua halaman tampil bila total <= ukuran jendela", () => {
    expect(getPageWindow(1, 1)).toEqual([1]);
    expect(getPageWindow(2, 3)).toEqual([1, 2, 3]);
  });

  it("jendela bergeser mengikuti halaman aktif dan tidak melewati batas", () => {
    expect(getPageWindow(1, 20)).toEqual([1, 2, 3, 4, 5]);
    expect(getPageWindow(7, 20)).toEqual([5, 6, 7, 8, 9]);
    expect(getPageWindow(20, 20)).toEqual([16, 17, 18, 19, 20]);
  });

  it("input ngawur tetap menghasilkan halaman valid", () => {
    expect(getPageWindow(0, 0)).toEqual([1]);
    expect(getPageWindow(Number.NaN, 4)).toEqual([1, 2, 3, 4]);
  });
});

describe("pageRange", () => {
  it("rentang baris mengikuti halaman dan total", () => {
    expect(pageRange(1, 25, 0)).toEqual({ from: 0, to: 0 });
    expect(pageRange(1, 25, 60)).toEqual({ from: 1, to: 25 });
    expect(pageRange(3, 25, 60)).toEqual({ from: 51, to: 60 });
  });
});
