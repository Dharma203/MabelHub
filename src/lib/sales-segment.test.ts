import { activeSalesSegment, parseSalesSegment, parseSalesSegments, priceLabelForSalesSegment, priceModeForSalesSegment, segmentForKlpd } from "./sales-segment";

describe("sales-segment", () => {
  it("hanya menerima B2B, B2C, dan B2G", () => {
    expect(parseSalesSegment("b2b")).toBe("B2B");
    expect(parseSalesSegment(" B2G ")).toBe("B2G");
    expect(parseSalesSegment("B2G-R1")).toBeNull();
    expect(parseSalesSegment("")).toBeNull();
    expect(parseSalesSegment(undefined)).toBeNull();
  });

  it("membaca satu atau banyak segmen", () => {
    expect(parseSalesSegments("b2b")).toEqual(["B2B"]);
    expect(parseSalesSegments(["B2G", "b2b", "B2G", "x"])).toEqual(["B2B", "B2G"]);
    expect(parseSalesSegments(undefined)).toEqual([]);
  });

  it("memilih segmen yang berlaku untuk usulan", () => {
    expect(activeSalesSegment(["B2B"], "B2C")).toBe("B2B");
    expect(activeSalesSegment(["B2B", "B2G"], "B2G-R1")).toBe("B2G");
    expect(activeSalesSegment(["B2B", "B2G"], "B2C")).toBeNull();
    expect(activeSalesSegment(["B2B", "B2G"], "")).toBeNull();
    expect(activeSalesSegment([], "B2B")).toBeNull();
  });

  it("memetakan segmen ke mode harga dan label", () => {
    expect(priceModeForSalesSegment("B2B")).toBe("partner");
    expect(priceModeForSalesSegment("B2C")).toBe("b2c");
    expect(priceModeForSalesSegment("B2G")).toBe("srp");
    expect(priceLabelForSalesSegment("B2B")).toBe("Harga Partner");
    expect(priceLabelForSalesSegment("B2G")).toBe("Harga Tayang");
    expect(priceLabelForSalesSegment("B2C")).toBe("Harga Retail");
  });
});

describe("segmentForKlpd", () => {
  it("menurunkan segmen dari KLPD", () => {
    expect(segmentForKlpd("Kementerian Agama")).toBe("B2G");
    expect(segmentForKlpd("Swasta B2B")).toBe("B2B");
    expect(segmentForKlpd("SWASTA B2C")).toBe("B2C");
    expect(segmentForKlpd("Swasta")).toBeNull();
    expect(segmentForKlpd("")).toBeNull();
  });
});
