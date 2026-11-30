import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TeeSlot",
    short_name: "TeeSlot",
    description: "Book tee times at your golf club",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f7f6",
    theme_color: "#1f6f43",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
