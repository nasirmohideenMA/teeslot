import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings and vars. Not needed for builds.
if (process.env.NODE_ENV === "development") initOpenNextCloudflareForDev();
