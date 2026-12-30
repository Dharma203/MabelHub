import { contractStats, shareOf, type StatProject } from "./procurement-stats";

const ani = { userId: "a", name: "Ani" };
const budi = { userId: "b", name: "Budi" };
const project = (over: Partial<StatProject>): StatProject => ({
  status: "DEAL",
  kontraks: [],
  instansi: "Dinas A",
  sales: ani,
  sphNumbers: ["1"],
  items: [{ qty: 2, hargaKontrak: null, hargaJual: 100 }],
  ...over,
});
const sph = [
  { number: "1", company: "ardit", sales: ani },
  { number: "2", company: "mekar", sales: ani },
];

it("menghitung kontrak per marketing dan bendera", () => {
  const stats = contractStats(
    [
      project({}),
      project({ sphNumbers: ["2"], instansi: " dinas  a", sales: undefined, items: [{ qty: 1, hargaKontrak: 50, hargaJual: 100 }] }),
      project({ status: "BATAL", kontraks: [{}] }),
      project({ status: "NEGOSIASI" }),
    ],
    sph,
    [ani, budi],
  );
  expect(stats.total).toMatchObject({ kontrak: 2, instansi: 1, bendera: 2, pengadaan: 250 });
  expect(stats.marketing).toEqual([{ key: "a", name: "Ani", bendera: 2, instansi: 1, kontrak: 2, pengadaan: 250 }]);
  expect(stats.idle).toEqual(["Budi"]);
  expect(stats.bendera.map((b) => [b.key, b.pengadaan])).toEqual([["ardit", 200], ["mekar", 50]]);
});

it("menghitung porsi", () => {
  expect([shareOf(1, 3), shareOf(0, 0)]).toEqual(["33,3%", "0%"]);
});
