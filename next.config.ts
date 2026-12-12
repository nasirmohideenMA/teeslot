import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  // Membership applications upload documents (up to 2 MB each) through a server action.
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings and vars. Not needed for builds.
if (process.env.NODE_ENV === "development") initOpenNextCloudflareForDev();
