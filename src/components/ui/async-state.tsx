/** Menampilkan loading, error + "Coba lagi", atau isi. Dipakai semua halaman yang memuat data. */
export function AsyncState({
  loading,
  error,
  onRetry,
  loadingText = "Memuat data…",
  children,
}: {
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  loadingText?: string;
  children: React.ReactNode;
}) {
  if (loading) return <div className="loading">{loadingText}</div>;
  if (error) return <ErrorBox message={error} onRetry={onRetry} />;
  return <>{children}</>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      {message}
      {onRetry && (
        <>
          {" "}
          <button type="button" className="link-button" onClick={onRetry}>Coba lagi</button>
        </>
      )}
    </div>
  );
}
