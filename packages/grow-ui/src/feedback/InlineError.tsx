"use client";

export type InlineErrorProps = {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  retryLabel?: string;
  className?: string;
};

export default function InlineError({ message, onRetry, retrying = false, retryLabel = "Retry", className }: InlineErrorProps) {
  return (
    <div
      role="alert"
      aria-busy={retrying}
      className={`flex flex-col items-start gap-3 rounded-lg border border-[var(--color-neutral-100)] bg-[var(--color-neutral-100)] p-4 ${className ?? ""}`}
    >
      <p className="text-base text-[var(--color-text)]">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="rounded-md border border-[var(--color-neutral-300)] px-3 py-1 text-base text-[var(--color-text)] cursor-pointer hover:bg-[var(--color-neutral-200)] focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {retryLabel}
      </button>
    </div>
  );
}
