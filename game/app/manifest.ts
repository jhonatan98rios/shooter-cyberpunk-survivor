import type { MetadataRoute } from "next";

// Web app manifest. Installed to the home screen, the game opens fullscreen and in landscape (the
// only orientation touch play supports).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cyberpunk Psycho Survivor",
    short_name: "Psycho Survivor",
    description: "Browser action-survival game in a cyberpunk city.",
    start_url: "/",
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#05060c",
    theme_color: "#05060c",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
