import Link from "@/components/ui/Link";
import { requirePermission } from "@/lib/data";
import { teeSets } from "@/lib/scores";
import CompetitionForm from "@/components/competitions/CompetitionForm";
import { addDays } from "@/lib/rules";

export default async function NewCompetition({ params }: { params: Promise<{ club: string }> }) {
  const slug = (await params).club;
  const { club, now } = await requirePermission(slug, "tournaments");
  const tees = await teeSets(club.id);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${slug}/competitions`} className="inline-flex min-h-11 items-center text-sm text-muted">← Competitions</Link>
      <h1 className="mt-2 mb-4">New competition</h1>
      {!tees.length && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Add the course tees in <Link href={`/${slug}/admin`} className="underline">Club settings</Link> first, so handicaps and scores can be worked out.
        </p>
      )}
      <CompetitionForm
        slug={slug}
        tees={tees.map((t) => ({ id: t.id, name: t.name }))}
        startTees={club.rules.startTees}
        value={{
          name: "",
          play_date: addDays(now.date, 7),
          format: "individual",
          scoring: "stroke",
          team_size: 1,
          tee_set_id: tees[0]?.id ?? null,
          allowance: 95,
          team_allowances: [],
          group_size: club.rules.maxPlayers || 4,
          max_field: null,
          entry_fee: 0,
          visitor_fee: 0,
          open: false,
          entries_open: true,
          start_time: club.rules.weekday.first > "07:00" ? club.rules.weekday.first : "07:00",
          interval_min: club.rules.intervalMin,
          shotgun: false,
          start_tee: club.rules.startTees[0],
          divisions: [],
          main_prize_first: "gross",
          seeding: "handicap",
          sponsor_name: null,
          has_logo: false,
          notes: null,
        }}
      />
    </div>
  );
}
