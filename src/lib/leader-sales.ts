/** Leader Sales melihat semua data tetapi hanya boleh menulis di E-Procurement dan Usulan Sales. */

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Tulis yang diizinkan: [method, pola path]. Pola dicek utuh, bukan prefix. */
const WRITE_ALLOW: readonly [string, RegExp][] = [
  ["POST", /^\/api\/e-procurement\/requests$/],
  ["PUT", /^\/api\/e-procurement\/requests\/[^/]+$/],
  ["PUT", /^\/api\/e-procurement\/requests\/[^/]+\/brand-photos$/],
  ["POST", /^\/api\/e-procurement\/proposals$/],
  ["PUT", /^\/api\/e-procurement\/proposals\/[^/]+$/],
  ["POST", /^\/api\/e-procurement\/proposals\/[^/]+\/email$/],
  ["POST", /^\/api\/uploads\/e-procurement$/],
  ["POST", /^\/api\/qms\/kontrak\/[^/]+\/dokumentasi$/],
  ["DELETE", /^\/api\/qms\/kontrak\/[^/]+\/dokumentasi\/[^/]+$/],
  ["POST", /^\/api\/auth\/logout$/],
  ["PATCH", /^\/api\/notifications(\/.*)?$/],
  ["POST", /^\/api\/notifications(\/.*)?$/],
];

export function leaderSalesMayCall(method: string, pathname: string): boolean {
  const m = method.toUpperCase();
  if (READ_METHODS.has(m)) return true;
  return WRITE_ALLOW.some(([allowed, rx]) => allowed === m && rx.test(pathname));
}
