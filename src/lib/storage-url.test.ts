import { isStorageUrl } from "./storage-url";

describe("isStorageUrl", () => {
  const endpoint = "https://s3.example.com";

  it("menerima host storage dan subdomainnya", () => {
    expect(isStorageUrl("https://s3.example.com/bucket/a.webp?X-Amz=1", endpoint)).toBe(true);
    expect(isStorageUrl("https://bucket.s3.example.com/a.webp", endpoint)).toBe(true);
  });

  it("menolak host lain, skema lain, dan endpoint kosong", () => {
    expect(isStorageUrl("https://evil.com/a.webp", endpoint)).toBe(false);
    expect(isStorageUrl("https://s3.example.com.evil.com/a", endpoint)).toBe(false);
    expect(isStorageUrl("file:///etc/passwd", endpoint)).toBe(false);
    expect(isStorageUrl("https://s3.example.com/a", "")).toBe(false);
  });
});
