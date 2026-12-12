import type { Notice } from "@/lib/extras-data";
import { formatDate } from "@/lib/time";

export default function NoticeCard({ slug, n, compact = false }: { slug: string; n: Notice; compact?: boolean }) {
  return (
    <article className={`card p-4 ${n.pinned ? "border-brand" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">{n.title}</h3>
        <span className="shrink-0 text-xs text-neutral-500">
          {n.pinned ? "Pinned · " : ""}
          {formatDate(n.created_at.slice(0, 10))}
        </span>
      </div>
      {n.body && <p className={`mt-1 whitespace-pre-line text-sm text-neutral-700 ${compact ? "line-clamp-3" : ""}`}>{n.body}</p>}
      {n.has_image && !compact && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/${slug}/club/notices/${n.id}/image`} alt="" className="mt-3 max-h-96 w-full rounded-lg object-contain" loading="lazy" />
      )}
    </article>
  );
}
