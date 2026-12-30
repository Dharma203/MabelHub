/** @jest-environment node */
import { createFakeDb } from "../../test/helpers/fake-mongo";
import { withProductNames } from "./product-names";
import { groupQuotationItems } from "./quotation";

it("nama produk diambil dari katalog bila cocok tunggal, lalu dipakai di surat", async () => {
  const db = createFakeDb({
    katalog_produk: [
      { merek: "HDE", namaProduk: "HDe LED Outdoor", spesifikasiProduk: "P3" },
      { merek: "HDE", namaProduk: "Kembar A", spesifikasiProduk: "X" },
      { merek: "HDE", namaProduk: "Kembar B", spesifikasiProduk: "X" },
    ],
  });
  const items = await withProductNames(db as never, [
    { merek: "HDE", spesifikasi: "P3 ", perusahaanAdminItem: "Ardit", statusBarangAdmin: "Done", qty: 1, hargaPenawaran: 1000 },
    { merek: "HDE", spesifikasi: "X" },
  ]);
  expect(items.map((it) => it.namaProduk)).toEqual(["HDe LED Outdoor", undefined]);
  expect(groupQuotationItems([{ ...items[0], hargaJualSatuan: 1000 } as never])[0].lines[0]).toMatchObject({ name: "HDe LED Outdoor", photoKey: "hde" });
});
