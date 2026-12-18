import { BasePopupProps } from "./BasePopup";

/**
 * Error popups stay blocking unless the consumer passes `onClose`; then every standard way out
 * (close button, OK, Escape, backdrop) calls it.
 */
export function errorPopupDismissProps(onClose: BasePopupProps["onClose"]): Partial<BasePopupProps> {
  if (!onClose) return { isDismissable: false };
  return {
    isDismissable: true,
    showOkButton: true,
    okButtonText: "OK",
    closeOnEscape: true,
    closeOnBackdrop: true,
    trapFocus: true,
  };
}
