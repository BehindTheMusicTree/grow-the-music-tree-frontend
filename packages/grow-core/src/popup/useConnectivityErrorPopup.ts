"use client";

import { ReactNode, useEffect, useRef } from "react";
import {
  AuthRequired,
  BackendError,
  ClientError,
  ConnectivityError,
  ServiceError,
} from "../transport/app-errors/app-error";
import { ErrorCode } from "../transport/app-errors/app-error-codes";
import { useConnectivityError } from "../transport/connectivity-error-context";
import { AUTH_POPUP_TYPE, usePopup } from "./PopupContext";

export interface ConnectivityErrorPopupRenderers {
  renderAuthPopup: () => ReactNode;
  renderSpotifyOnlyAuthPopup: () => ReactNode;
  renderSpotifyAuthErrorPopup: (params: { message: string; errorCode: ErrorCode; onClose: () => void }) => ReactNode;
  renderGoogleAuthErrorPopup: (params: { message: string; onClose: () => void }) => ReactNode;
}

export interface UseConnectivityErrorPopupOptions {
  isAccountPage: boolean;
  routeRequiresAuth: boolean;
  routeRequiresSpotify: boolean;
  renderers: ConnectivityErrorPopupRenderers;
}

const ALWAYS_REDISPLAY_ON_REPEAT = [BackendError, ClientError, ServiceError];

/**
 * Classifies the shared connectivity-error state into the right popup and shows it. Consuming apps
 * supply the actual popup components via `renderers` since those are app-branded; this hook owns
 * only the error -> popup-kind decision, so a fix here (e.g. a route not requiring auth still
 * surfacing an unexpected AuthRequired) applies to every app instead of needing a per-app patch.
 */
export function useConnectivityErrorPopup({
  isAccountPage,
  routeRequiresAuth,
  routeRequiresSpotify,
  renderers,
}: UseConnectivityErrorPopupOptions): void {
  const { showPopup, hidePopup } = usePopup();
  const { connectivityError, clearConnectivityError } = useConnectivityError();
  const currentConnectivityErrorRef = useRef<typeof ConnectivityError | null>(null);
  const renderersRef = useRef(renderers);
  renderersRef.current = renderers;

  useEffect(() => {
    if (connectivityError === null) {
      if (currentConnectivityErrorRef.current !== null) {
        currentConnectivityErrorRef.current = null;
        hidePopup();
      }
      return;
    }

    const error = connectivityError;
    const isSpotifyAllowlistOrAuthError =
      error instanceof BackendError &&
      [ErrorCode.BACKEND_SPOTIFY_USER_NOT_IN_ALLOWLIST, ErrorCode.BACKEND_SPOTIFY_AUTHENTICATION_ERROR].includes(
        error.code,
      );

    if (isSpotifyAllowlistOrAuthError && !routeRequiresSpotify) {
      hidePopup();
      clearConnectivityError();
      currentConnectivityErrorRef.current = null;
      return;
    }

    if (
      currentConnectivityErrorRef.current == null ||
      (!ALWAYS_REDISPLAY_ON_REPEAT.includes(currentConnectivityErrorRef.current) &&
        !(connectivityError instanceof currentConnectivityErrorRef.current))
    ) {
      const renderer = renderersRef.current;
      let popup: ReactNode | null = null;
      let popupType: string | null = null;

      if (!isAccountPage && routeRequiresAuth && error instanceof AuthRequired) {
        popup = renderer.renderAuthPopup();
        popupType = AUTH_POPUP_TYPE;
      } else if (
        !isAccountPage &&
        routeRequiresSpotify &&
        error instanceof BackendError &&
        error.code === ErrorCode.BACKEND_SPOTIFY_AUTHORIZATION_REQUIRED
      ) {
        popup = renderer.renderSpotifyOnlyAuthPopup();
        popupType = AUTH_POPUP_TYPE;
      } else if (
        routeRequiresSpotify &&
        error instanceof BackendError &&
        [ErrorCode.BACKEND_SPOTIFY_USER_NOT_IN_ALLOWLIST, ErrorCode.BACKEND_SPOTIFY_AUTHENTICATION_ERROR].includes(
          error.code,
        )
      ) {
        popup = renderer.renderSpotifyAuthErrorPopup({
          message: error.message,
          errorCode: error.code,
          onClose: () => hidePopup(),
        });
      } else if (
        error instanceof BackendError &&
        [
          ErrorCode.BACKEND_GOOGLE_AUTHENTICATION_ERROR,
          ErrorCode.BACKEND_GOOGLE_OAUTH_MISCONFIGURED,
          ErrorCode.BACKEND_GOOGLE_OAUTH_CODE_INVALID_OR_EXPIRED,
        ].includes(error.code)
      ) {
        popup = renderer.renderGoogleAuthErrorPopup({ message: error.message, onClose: () => hidePopup() });
      }

      if (popup) {
        showPopup(popup, popupType);
      }

      currentConnectivityErrorRef.current = error.constructor as typeof ConnectivityError;
    }
  }, [
    connectivityError,
    showPopup,
    hidePopup,
    clearConnectivityError,
    isAccountPage,
    routeRequiresAuth,
    routeRequiresSpotify,
  ]);
}
