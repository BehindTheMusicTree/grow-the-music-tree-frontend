"use client";

import { FaSpotify } from "react-icons/fa";
import { BasePopup, BasePopupProps } from "./BasePopup";
import { Button } from "@behindthemusictree/ui";
import { User } from "lucide-react";
import { getSpotifyAllowlistMailtoHref } from "@behindthemusictree/grow-core/transport";

type SpotifyAuthErrorPopupProps = Omit<BasePopupProps, "title" | "children" | "icon" | "isDismissable"> & {
  message: string;
  details?: string;
  onClose: () => void;
  /**
   * Support contact email used to build the allowlist-request mailto link. Passed by the
   * consuming app (from whatever env var / config it uses) so this package doesn't assume a
   * specific env var name.
   */
  contactEmail?: string | null;
};

export default function SpotifyAuthErrorPopup({
  message,
  details,
  onClose,
  contactEmail = null,
  ...rest
}: SpotifyAuthErrorPopupProps) {
  const requestAccessHref = getSpotifyAllowlistMailtoHref(contactEmail);

  return (
    <BasePopup
      {...rest}
      title="Authentication Failed"
      isDismissable
      icon={User}
      children={
        <div className="flex flex-col items-center space-y-8 py-4">
          <FaSpotify className="text-[#1DB954] text-7xl" />
          <div className="space-y-3 text-center">
            <p className="text-xl font-medium text-[var(--color-text)]">{message}</p>
            {details && (
              <p className="text-body text-[var(--color-neutral-500)] bg-[var(--color-neutral-100)] p-3 rounded-lg border border-[var(--color-neutral-100)]">{details}</p>
            )}
            <div className="space-y-2 text-center">
              <p className="text-base text-[var(--color-neutral-700)]">
                The Spotify app is in development mode, so only allowlisted accounts can connect.
              </p>
              {requestAccessHref && contactEmail ? (
                <p className="text-base text-[var(--color-neutral-700)]">
                  Request access by emailing your{" "}
                  <a
                    href={requestAccessHref}
                    className="text-[#1DB954] font-medium underline hover:no-underline focus:outline-none focus:ring-2 focus:ring-[#1DB954] focus:ring-offset-1 rounded"
                  >
                    Spotify full name and Spotify email address
                  </a>{" "}
                  to{" "}
                  <a
                    href={requestAccessHref}
                    className="text-[#1DB954] font-medium underline hover:no-underline focus:outline-none focus:ring-2 focus:ring-[#1DB954] focus:ring-offset-1 rounded"
                  >
                    {contactEmail}
                  </a>
                  .
                </p>
              ) : (
                <p className="text-base text-[var(--color-neutral-700)]">To request access, contact the app owner.</p>
              )}
            </div>
          </div>
          <Button
            onClick={onClose}
            className="bg-[#1DB954] hover:bg-[#1DB954]/90 text-white w-full max-w-xs transform transition-all duration-200 hover:scale-[1.02] shadow-lg hover:shadow-xl"
          >
            <FaSpotify className="mr-2 text-lg" />
            Try Again
          </Button>
        </div>
      }
    />
  );
}
