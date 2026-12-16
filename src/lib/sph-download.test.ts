import { newSphKey, sphDownloadUrl, verifySphLink } from "./sph-download";

describe("tautan unduh SPH", () => {
  const OLD = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = "rahasia-uji";
  });
  afterAll(() => {
    process.env.JWT_SECRET = OLD;
  });

  const parts = (url: string) => {
    const q = new URL(url).searchParams;
    return { key: q.get("k")!, exp: Number(q.get("e")), sig: q.get("s")! };
  };

  it("tautan yang baru dibuat sah", () => {
    const key = newSphKey();
    const { exp, sig } = parts(sphDownloadUrl("https://app.test/", key, "SPH 1.pdf"));
    expect(verifySphLink(key, exp, sig)).toBe(true);
  });

  it("menolak kunci lain, tanda tangan salah, dan tautan kedaluwarsa", () => {
    const key = newSphKey();
    const { exp, sig } = parts(sphDownloadUrl("https://app.test", key, "a.pdf"));
    expect(verifySphLink(newSphKey(), exp, sig)).toBe(false);
    expect(verifySphLink(key, exp, sig.replace(/.$/, "0"))).toBe(false);
    const old = parts(sphDownloadUrl("https://app.test", key, "a.pdf", Date.now() - 40 * 86_400_000));
    expect(verifySphLink(key, old.exp, old.sig)).toBe(false);
    expect(verifySphLink("../../etc/passwd", exp, sig)).toBe(false);
  });
});
