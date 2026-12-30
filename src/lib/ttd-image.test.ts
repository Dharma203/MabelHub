/** @jest-environment node */
import { streamTtdImage } from "./ttd-image";

jest.mock("@/lib/storage", () => ({
  getStorage: () => ({ getSignedUrl: async () => ({ url: "https://storage.test/ttd.png" }) }),
}));

describe("streamTtdImage", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [404, 404],
    [500, 502],
  ])("status storage %i menjadi %i", async (upstream, expected) => {
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(null, { status: upstream }));
    const res = await streamTtdImage("ttd/a.png", "image/png", "http://app.test/x");
    expect(res.status).toBe(expected);
  });
});
