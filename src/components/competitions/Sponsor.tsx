export default function Sponsor({ base, name, logo }: { base: string; name: string | null; logo: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-2">
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${base}/logo`} alt={name ?? "Sponsor"} className="h-10 w-auto max-w-[8rem] object-contain" />
      )}
      <span className="text-sm text-neutral-600">
        Sponsored by <strong className="text-neutral-800">{name ?? ""}</strong>
      </span>
    </div>
  );
}
