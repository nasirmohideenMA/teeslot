import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  // The commit being built (set by GitHub Actions). Lets an open app notice a newer version: see UpdateCheck.
  env: { BUILD_ID: process.env.GITHUB_SHA ?? "dev" },
  // Membership applications upload documents (up to 2 MB each) through a server action.
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings and vars. Not needed for builds.
if (process.env.NODE_ENV === "development") initOpenNextCloudflareForDev();
