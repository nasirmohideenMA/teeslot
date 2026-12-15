import Link from "@/components/ui/Link";
import Icon from "./Icon";

/** The one back link style, the same as PageHead's: chevron and the name of the page it returns to. */
export default function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
      <Icon name="back" className="size-4" />
      {label}
    </Link>
  );
}
