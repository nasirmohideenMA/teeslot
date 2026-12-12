"use client";

import { useState } from "react";

/** A collapsible section: a tappable title, the content hidden until opened. Fields inside are still submitted. */
export default function Fold({
  title,
  open,
  children,
  grid,
  className = "",
}: {
  title: React.ReactNode;
  open?: boolean;
  children: React.ReactNode;
  grid?: boolean;
  className?: string;
}) {
  // Only the first render decides: a later refresh (after saving) must not close what the user opened.
  const [initial] = useState(!!open);
  return (
    <details className={`fold card px-4 ${className}`} open={initial}>
      <summary>{title}</summary>
      <div className={`pb-4 ${grid ? "grid gap-4 sm:grid-cols-2" : "space-y-3"}`}>{children}</div>
    </details>
  );
}
