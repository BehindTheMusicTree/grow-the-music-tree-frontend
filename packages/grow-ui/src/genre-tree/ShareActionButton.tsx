"use client";

import { Share2 } from "lucide-react";
import { ActionButton, IconButton } from "@behindthemusictree/ui";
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
      <IconButton aria-label={`Share ${target.name}`} title={`Share ${target.name}`} style={{ color: "inherit" }} onClick={openSharePopup}>
        <Share2 aria-hidden="true" className="h-4 w-4" />
      </IconButton>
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
