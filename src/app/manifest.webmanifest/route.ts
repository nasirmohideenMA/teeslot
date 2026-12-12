/** TeeSlot's own manifest, for pages outside a club. Club pages link their club's manifest instead. */
export function GET() {
  return Response.json(
    {
      name: "TeeSlot",
      short_name: "TeeSlot",
      description: "Book tee times at your golf club",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#f6f7f6",
      theme_color: "#1f6f43",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
