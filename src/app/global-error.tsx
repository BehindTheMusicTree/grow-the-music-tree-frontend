"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // A digest means the server rendered the failure and reported it, with the real message and stack.
    if (error.digest) return;
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-gray-800">
          <h1 className="text-title">Something went wrong</h1>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded bg-gray-800 px-4 py-2 text-white hover:bg-gray-700"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
