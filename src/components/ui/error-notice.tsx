import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ErrorNoticeProps = {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
};

/** Pita error baku: pesan dari API + satu aksi pemulihan (coba lagi). */
export function ErrorNotice({
  message,
  onRetry,
  retryLabel = "Coba lagi",
  className,
}: ErrorNoticeProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm font-semibold text-destructive",
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">{message}</span>
      {onRetry ? (
        <Button type="button" size="sm" variant="destructive" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
