"use client";

import { Share2 } from "lucide-react";
import { ActionButton } from "@behindthemusictree/ui";
import { usePopup } from "@behindthemusictree/grow-core/popup";
import type { GenreTreeShareTarget } from "./share";
import SharePopup from "./SharePopup";

type ShareActionButtonProps = {
  target: GenreTreeShareTarget;
  url: string;
  /** "header" is the compact icon in a panel's title row; "band" is the labelled action in the action band. */
  placement?: "band" | "header";
};

export default function ShareActionButton({ target, url, placement = "band" }: ShareActionButtonProps) {
  const { showPopup, hidePopup } = usePopup();

  const openSharePopup = () => {
    showPopup(<SharePopup target={target} url={url} onClose={hidePopup} />);
  };

  if (placement === "header") {
    return (
      <ActionButton
        icon={<Share2 aria-hidden="true" className="w-5 h-5" />}
        label={`Share ${target.name}`}
        iconOnly
        compact
        title={`Share ${target.name}`}
        onClick={openSharePopup}
      />
    );
  }

  return (
    <ActionButton
      icon={<Share2 aria-hidden="true" className="w-5 h-5" />}
      label="Share"
      compact
      aria-label={`Share ${target.name}`}
      title={`Share ${target.name}`}
      onClick={openSharePopup}
    />
  );
}
