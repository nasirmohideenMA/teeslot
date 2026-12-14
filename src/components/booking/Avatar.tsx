/** A member's photo, or their initials in a circle. */
export default function Avatar({ name, photo, size = 40 }: { name: string; photo: string | null; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- small data URL, nothing to optimise
    <img src={photo} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover ring-2 ring-white shadow-[var(--shadow-card)]" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-soft to-brand-tint font-semibold tracking-wide text-brand-dark ring-1 ring-brand/10"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials}
    </span>
  );
}
