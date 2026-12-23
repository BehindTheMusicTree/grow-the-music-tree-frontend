import type { Page } from "@playwright/test";

// A local stand-in for the YouTube IFrame API: a track becomes ready without reaching youtube.com.
export async function installYoutube(page: Page) {
  await page.addInitScript(() => {
    class Player {
      constructor(mount: HTMLElement, options: { events: { onReady: (event: unknown) => void } }) {
        const frame = document.createElement("iframe");
        frame.style.cssText = "width:100%;height:100%;border:0";
        mount.replaceWith(frame);
        setTimeout(() => options.events.onReady({ target: this }), 0);
      }
      playVideo() {}
      pauseVideo() {}
      seekTo() {}
      setVolume() {}
      getVolume() {
        return 100;
      }
      getCurrentTime() {
        return 0;
      }
      getDuration() {
        return 200;
      }
      destroy() {}
    }
    Object.assign(window, { YT: { Player, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 } } });
  });
}
