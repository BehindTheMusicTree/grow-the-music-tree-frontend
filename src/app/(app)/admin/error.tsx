"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";

export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    // A digest means the server rendered the failure and reported it, with the real message and stack.
    if (error.digest) return;
    Sentry.captureException(error);
  }, [error]);

  return <InlineError message="This admin page could not be loaded." onRetry={retry} className="m-4" />;
}
