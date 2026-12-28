/** Hanya host storage (S3_ENDPOINT) yang boleh diambil, supaya endpoint ini bukan proxy bebas. */
export function isStorageUrl(raw: string, endpoint = process.env.S3_ENDPOINT): boolean {
  try {
    const target = new URL(raw);
    const host = endpoint ? new URL(endpoint).host : "";
    return (target.protocol === "https:" || target.protocol === "http:") && !!host && (target.host === host || target.host.endsWith(`.${host}`));
  } catch {
    return false;
  }
}
