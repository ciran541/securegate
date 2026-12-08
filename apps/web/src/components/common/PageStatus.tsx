import { Loader2 } from "lucide-react";

/** A centred spinner + text, announced to screen readers. */
export function PageStatus({ text, fullScreen = false }: { text: string; fullScreen?: boolean }) {
  return (
    <div
      role="status"
      className={`flex items-center justify-center gap-2 text-muted-foreground ${fullScreen ? "min-h-screen" : "py-24"}`}
    >
      <Loader2 className="size-5 animate-spin" aria-hidden />
      <span>{text}</span>
    </div>
  );
}
