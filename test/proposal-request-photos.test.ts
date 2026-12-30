/** @jest-environment node */
import { isOwnUpload } from "@/lib/eproc-photos";
import { emptyItem } from "@/lib/sales-proposal";
import { requestAttachment, signCatalogAttachments, unusedByProposal } from "@/lib/sales-proposal-photos";
import { createFakeDb } from "./helpers/fake-mongo";

const keys = {
  fotoKey: "e-procurement/2026/12/11111111-1111-1111-1111-111111111111.webp",
  thumbKey: "e-procurement/2026/12/11111111-1111-1111-1111-111111111111_thumb.webp",
};

beforeAll(() => {
  process.env.JWT_SECRET = "test";
});

it("foto barang request jadi lampiran yang lolos pemeriksaan simpan", () => {
  const image = requestAttachment({ requestId: "R-1", brandPhotoKeys: { "foto-a1": keys } }, "u1", { fotoId: "foto-a1", merek: "Asus" });
  expect(image?.url).toContain("/api/e-procurement/requests/R-1/photo?");
  expect(isOwnUpload(image, "u1")).toBe(true);
  expect(requestAttachment({ requestId: "R-1" }, "u1", { merek: "Asus" })).toBeUndefined();
});

it("lampiran URL katalog diberi key; yang tidak ada di katalog ditolak", async () => {
  const db = createFakeDb({ katalog_produk: [{ fotoKeys: [keys] }] });
  const item = (key: string) => ({ ...emptyItem("a"), nama: "A", lampiran: [{ url: `/api/katalog-produk/photo?key=${encodeURIComponent(key)}&size=full`, caption: "" }] });
  const found = await signCatalogAttachments(db as never, "u1", [item(keys.fotoKey)]);
  expect(found.ok && isOwnUpload(found.items[0].lampiran[0], "u1")).toBe(true);
  expect((await signCatalogAttachments(db as never, "u1", [item("lain")])).ok).toBe(false);
});

it("foto yang dipakai lampiran usulan tidak ikut dihapus", () => {
  const items = [{ ...emptyItem("a"), lampiran: [{ url: "x", caption: "", ...keys }] }];
  expect(unusedByProposal([keys], items)).toEqual([]);
  expect(unusedByProposal([keys])).toEqual([keys]);
});
