/**
 * @jest-environment node
 */
import { deletePhotos, resolvePhotos } from "@/lib/eproc-photos";
import { createFakeDb } from "./helpers/fake-mongo";

const del = jest.fn();
jest.mock("@/lib/storage", () => ({ getStorage: () => ({ delete: del }) }));

it("foto katalog dipakai ulang tanpa salinan dan tidak pernah dihapus", async () => {
  const db = createFakeDb({ katalog_produk: [{ fotoKeys: [{ fotoKey: "k.webp", thumbKey: "k_thumb.webp" }] }] });
  const result = await resolvePhotos({
    requestId: "R1",
    userId: "u1",
    db: db as never,
    photos: { "foto-a": "/api/katalog-produk/photo?key=k.webp&size=full" },
    uploads: {},
    items: [{ fotoId: "foto-a", merek: "HDE", qty: 1 }],
  });
  expect(result).toMatchObject({ ok: true, brandPhotoKeys: { "foto-a": { fotoKey: "k.webp", thumbKey: "k_thumb.webp", shared: true } } });
  await deletePhotos([{ fotoKey: "k.webp", thumbKey: "k_thumb.webp", shared: true }]);
  expect(del).not.toHaveBeenCalled();
});
