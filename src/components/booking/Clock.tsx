"use client";

import { useEffect, useState } from "react";

export default function Clock({ timeZone }: { timeZone: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <span>&nbsp;</span>;
  return <span>{now.toLocaleTimeString("en-IN", { timeZone, hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>;
}
