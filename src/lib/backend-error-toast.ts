import { toast } from "sonner";
import { AppError, ErrorCode, ErrorMessages } from "@behindthemusictree/grow-core/transport";

// Same code for concurrent failures collapses into one toast.
export const notifyBackendFailure = (error: Error) => {
  if (error instanceof AppError) {
    toast.error(error.message, { id: error.code });
    return;
  }
  toast.error(ErrorMessages[ErrorCode.CLIENT_UNKNOWN]);
};
