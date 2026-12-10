/** @jest-environment node */

import { readFile, unlink } from "fs/promises";
import path from "path";
import { GET as serveBrandPhoto } from "@/app/api/uploads/e-procurement/[filename]/route";
import { persistBrandPhotos } from "@/lib/eproc-brand-photo-storage";

it("writes base64 brand photos as files and returns a served URL", async () => {
  const photo = "data:image/png;base64,aGVsbG8=";
  const saved = await persistBrandPhotos({ daikin: photo }, "REQ-TEST");
  const url = saved.daikin;
  const filename = url.split("/").pop();
  expect(url).toMatch(/^\/api\/uploads\/e-procurement\//);
  if (!filename) throw new Error("Missing stored photo filename");

  const filePath = path.join(
    process.cwd(),
    "public",
    "uploads",
    "e-procurement",
    filename,
  );
  try {
    expect(await readFile(filePath)).toEqual(Buffer.from("hello"));
    const response = await serveBrandPhoto(
      new Request(`http://localhost${url}`),
      { params: Promise.resolve({ filename }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(
      Buffer.from("hello"),
    );
  } finally {
    await unlink(filePath);
  }
});
