import type { ReactNode } from "react";
import Icon from "@/components/ui/Icon";

/** One clubhouse TV link: what it shows, open it, or replace the link. */
export default function TvScreenCard({ title, url, children }: { title: string; url: string; children: ReactNode }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 p-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Icon name="tv" className="size-6" />
        </span>
        <div className="min-w-0 flex-1 font-semibold">{title}</div>
        <a href={url} target="_blank" rel="noreferrer" className="btn shrink-0">
          Open
        </a>
      </div>
      <div className="space-y-3 border-t border-line bg-canvas/60 p-4">
        <p className="font-mono text-[11px] leading-relaxed break-all text-muted">{url}</p>
        {children}
      </div>
    </div>
  );
}
