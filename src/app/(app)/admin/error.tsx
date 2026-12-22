"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";

export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return <InlineError message="This admin page could not be loaded." onRetry={retry} className="m-4" />;
}
