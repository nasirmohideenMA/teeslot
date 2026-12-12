// Installed-app (home screen) details for a club. Pure helpers, unit tested.

/** Short name under the home-screen icon: "Pilikula Golf Club" -> "Pilikula". */
export function appName(clubName: string): string {
  const short = clubName.replace(/\b(golf|country|club|and|the)\b|&/gi, " ").replace(/\s+/g, " ").trim();
  const name = short || clubName.trim() || "TeeSlot";
  return name.length <= 12 ? name : name.split(" ")[0].slice(0, 12);
}

type Icon = { src: string; sizes: string; type: string; purpose?: string };

/** Web app manifest for one club: opens full screen at the club's home page, with the club's logo when it has one. */
export function clubManifest(club: { slug: string; name: string; brand_color: string; logo: string | null }) {
  const icons: Icon[] = club.logo
    ? [
        { src: `${club.logo}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: `${club.logo}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: `${club.logo}/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]
    : [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ];
  return {
    id: `/${club.slug}`,
    name: club.name,
    short_name: appName(club.name),
    description: `${club.name}: tee times, scores and club life`,
    // "/" scope so every page of the app, including /<club> itself, stays inside the full-screen app.
    start_url: `/${club.slug}`,
    scope: "/",
    display: "standalone",
    display_override: ["standalone"],
    orientation: "portrait",
    theme_color: club.brand_color,
    background_color: club.brand_color,
    icons,
  };
}
