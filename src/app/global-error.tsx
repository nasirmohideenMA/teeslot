"use client";

import CrashScreen from "@/components/CrashScreen";

export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <CrashScreen {...props} />
      </body>
    </html>
  );
}
