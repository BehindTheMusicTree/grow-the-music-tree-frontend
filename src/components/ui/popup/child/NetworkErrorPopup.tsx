"use client";

import { ComponentProps } from "react";
import { NetworkErrorPopup as GrowUiNetworkErrorPopup } from "@behindthemusictree/grow-ui/popup";
import { BANNER_HEIGHT } from "@lib/constants/layout";

type NetworkErrorPopupProps = Omit<ComponentProps<typeof GrowUiNetworkErrorPopup>, "topOffset">;

export default function NetworkErrorPopup(props: NetworkErrorPopupProps) {
  return <GrowUiNetworkErrorPopup {...props} topOffset={BANNER_HEIGHT} />;
}
