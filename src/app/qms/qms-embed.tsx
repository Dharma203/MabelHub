/** Membungkus halaman lama agar bingkainya mengikuti shell QMS (lihat `.legacy-embed` di qms-extra.css). */
export function LegacyEmbed({ children }: { children: React.ReactNode }) {
  return <div className="legacy-embed">{children}</div>;
}
