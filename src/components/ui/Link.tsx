"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Next's Link, without fetching the next page in the background. Every page here is built fresh for the signed-in
 * member, so each background fetch is a full request to the server: a screen full of links (the menu, cards, the
 * hole numbers on a scorecard) sent a burst of requests nobody asked for, and on Cloudflare's free plan the app has
 * 100,000 requests a day for everyone together. Pages still open as soon as they are tapped.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
