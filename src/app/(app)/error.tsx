"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { ErrorCode } from "@behindthemusictree/grow-core/transport";
import InternalErrorPopup from "@components/ui/popup/child/InternalErrorPopup";

export default function AppError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // A digest means the server rendered the failure and reported it, with the real message and stack.
    if (error.digest) return;
    Sentry.captureException(error);
  }, [error]);

  return <InternalErrorPopup errorCode={ErrorCode.CLIENT_INTERNAL_ERROR} />;
}
