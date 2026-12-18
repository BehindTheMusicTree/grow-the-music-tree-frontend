"use client";

import { ComponentProps } from "react";
import { InternalErrorPopup as GrowUiInternalErrorPopup } from "@behindthemusictree/grow-ui/popup";
import { BANNER_HEIGHT } from "@lib/constants/layout";
import { publicEnv } from "@lib/env";

type InternalErrorPopupProps = Omit<ComponentProps<typeof GrowUiInternalErrorPopup>, "topOffset" | "contactEmail">;

export default function InternalErrorPopup(props: InternalErrorPopupProps) {
  return (
    <GrowUiInternalErrorPopup
      {...props}
      topOffset={BANNER_HEIGHT}
      contactEmail={publicEnv.NEXT_PUBLIC_CONTACT_EMAIL}
    />
  );
}
