/** @jest-environment node */
import { GET } from "@/app/api/e-procurement/photo-download/route";

jest.mock("@/lib/auth-server", () => ({
  assertLoggedIn: (req: Request) =>
    req.headers.get("cookie")?.includes("session=ok") ? { ok: true, session: {} } : { ok: false, status: 401, error: "Unauthorized" },
}));

const call = (url: string, cookie = "session=ok") =>
  GET(new Request(`http://localhost:3000/api/e-procurement/photo-download?url=${encodeURIComponent(url)}`, { headers: { cookie } }));

describe("GET /api/e-procurement/photo-download", () => {
  const realFetch = global.fetch;
  const fetchMock = jest.fn();
  beforeEach(() => {
    process.env.S3_ENDPOINT = "https://s3.example.com";
    fetchMock.mockReset().mockResolvedValue(new Response("img", { headers: { "content-type": "image/webp" } }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => { global.fetch = realFetch; });

  it("401 tanpa sesi", async () => {
    expect((await call("https://s3.example.com/a.webp", "")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("alamat API sendiri diambil dengan cookie sesi dan dikirim sebagai lampiran", async () => {
    const res = await call("/api/e-procurement/requests/R-1/photo?brand=x");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe("attachment");
    expect(res.headers.get("content-type")).toBe("image/webp");
    const [target, init] = fetchMock.mock.calls[0];
    expect(String(target)).toBe("http://localhost:3000/api/e-procurement/requests/R-1/photo?brand=x");
    expect(init.headers.cookie).toBe("session=ok");
  });

  it("URL storage diambil tanpa cookie; host lain dan path lain ditolak", async () => {
    expect((await call("https://s3.example.com/b/a.webp?X-Amz=1")).status).toBe(200);
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
    for (const bad of ["https://evil.com/a.webp", "//evil.com/api/x", "/uploads/a.jpg", "/api/../etc"]) {
      expect((await call(bad)).status).toBe(400);
    }
  });

  it("502 bila storage menolak", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 403 }));
    expect((await call("https://s3.example.com/a.webp")).status).toBe(502);
  });
});
