import { useEffect, useState } from "react";

// Same query as the app's `phone-landscape` variant: the detail panel is a sheet there even above `md`.
const PHONE_LANDSCAPE_QUERY = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";

export function usePhoneLandscape(): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(PHONE_LANDSCAPE_QUERY);
    setMatches(media.matches);
    const listener = (event: MediaQueryListEvent) => setMatches(event.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  return matches;
}
