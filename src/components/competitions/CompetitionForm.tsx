"use client";

import { startTransition, useActionState, useState } from "react";
import { saveCompetition } from "@/lib/tournament-actions";
import { defaultAllowance, formatDivisions, type Division, type Format } from "@/lib/tournament";
import { Message } from "../Message";

export type CompValues = {
  name: string;
  play_date: string;
  format: Format;
  scoring: "stroke" | "stableford";
  team_size: number;
  tee_set_id: string | null;
  allowance: number;
  team_allowances: number[];
  group_size: number;
  max_field: number | null;
  entry_fee: number;
  visitor_fee: number;
  open: boolean;
  entries_open: boolean;
  start_time: string;
  interval_min: number;
  shotgun: boolean;
  start_tee: string;
  divisions: Division[];
  main_prize_first: "gross" | "net";
  seeding: "handicap" | "random";
  sponsor_name: string | null;
  has_logo: boolean;
  notes: string | null;
};

export default function CompetitionForm({
  slug,
  id,
  value,
  tees,
  startTees,
}: {
  slug: string;
  id?: string;
  value: CompValues;
  tees: { id: string; name: string }[];
  startTees: string[];
}) {
  const [state, action, pending] = useActionState(saveCompetition.bind(null, slug, id ?? null), undefined);
  const [format, setFormat] = useState<Format>(value.format);
  const [teamSize, setTeamSize] = useState(value.team_size > 1 ? value.team_size : 4);
  const [allowance, setAllowance] = useState(String(value.allowance));
  const [teamPcts, setTeamPcts] = useState(value.team_allowances.join(", "));
  const [shotgun, setShotgun] = useState(value.shotgun);

  const pickFormat = (f: Format, size = teamSize) => {
    setFormat(f);
    const d = defaultAllowance(f, size);
    setAllowance(String(d.pct));
    setTeamPcts(d.team.join(", "));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-5"
    >
      <Group title="The event">
        <Field label="Name" name="name" defaultValue={value.name} wide placeholder="Monthly Medal" />
        <Field label="Day" name="play_date" type="date" defaultValue={value.play_date} />
        <div>
          <label className="label" htmlFor="tee_set_id">Tees</label>
          <select id="tee_set_id" name="tee_set_id" className="input" defaultValue={value.tee_set_id ?? tees[0]?.id ?? ""}>
            {format === "matchplay" && <option value="">Not needed</option>}
            {tees.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="format">Format</label>
          <select id="format" name="format" className="input" value={format} onChange={(e) => pickFormat(e.target.value as Format)}>
            <option value="individual">Individual (stroke play or Stableford)</option>
            <option value="fourball">Fourball better-ball (pairs)</option>
            <option value="scramble">Scramble (teams)</option>
            <option value="matchplay">Match play knockout</option>
          </select>
        </div>
        {(format === "individual" || format === "fourball") && (
          <div>
            <label className="label" htmlFor="scoring">Scoring</label>
            <select id="scoring" name="scoring" className="input" defaultValue={value.scoring}>
              <option value="stroke">Stroke play (gross and net)</option>
              <option value="stableford">Stableford points</option>
            </select>
          </div>
        )}
        {format === "scramble" && (
          <div>
            <label className="label" htmlFor="team_size">Players per team</label>
            <select
              id="team_size"
              name="team_size"
              className="input"
              value={teamSize}
              onChange={(e) => {
                setTeamSize(Number(e.target.value));
                pickFormat("scramble", Number(e.target.value));
              }}
            >
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
            </select>
          </div>
        )}
        {format === "matchplay" && (
          <div>
            <label className="label" htmlFor="seeding">Bracket</label>
            <select id="seeding" name="seeding" className="input" defaultValue={value.seeding}>
              <option value="handicap">Seeded by handicap</option>
              <option value="random">Random draw</option>
            </select>
          </div>
        )}
      </Group>

      <Group title="Handicaps">
        {format === "scramble" ? (
          <div className="col-span-2">
            <label className="label" htmlFor="team_allowances">Team handicap: % of each player&apos;s course handicap, lowest first</label>
            <input id="team_allowances" name="team_allowances" className="input" value={teamPcts} onChange={(e) => setTeamPcts(e.target.value)} />
            <input type="hidden" name="allowance" value={100} />
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="allowance">
              {format === "matchplay" ? "% of the handicap difference" : "% of course handicap"}
            </label>
            <input id="allowance" name="allowance" inputMode="decimal" className="input" value={allowance} onChange={(e) => setAllowance(e.target.value)} />
          </div>
        )}
        {format === "individual" && (
          <div className={format === "individual" ? "" : "col-span-2"}>
            <label className="label" htmlFor="divisions">Divisions (optional)</label>
            <input id="divisions" name="divisions" className="input" defaultValue={formatDivisions(value.divisions)} placeholder="A 0-12, B 13-24" />
          </div>
        )}
        <p className="col-span-2 -mt-1 text-xs text-neutral-500">
          Filled in with the usual World Handicap System allowance for the format. Divisions go by the handicap players get on the day.
        </p>
      </Group>

      <Group title="Entries">
        <Field label="Member entry fee (₹, on their bill)" name="entry_fee" defaultValue={value.entry_fee / 100 || ""} placeholder="0" />
        <Field label="Maximum field (empty = no limit)" name="max_field" defaultValue={value.max_field ?? ""} />
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="open" defaultChecked={value.open} /> Open event: non-members can enter through a public link
        </label>
        <Field label="Non-member entry fee (₹)" name="visitor_fee" defaultValue={value.visitor_fee / 100 || ""} placeholder="0" />
        {id && (
          <label className="flex items-center gap-2 self-end pb-3 text-sm">
            <input type="checkbox" name="entries_open" defaultChecked={value.entries_open} /> Entries open
          </label>
        )}
      </Group>

      {format !== "matchplay" && (
        <Group title="Draw and tee times">
          <Field label="First tee time" name="start_time" type="time" defaultValue={value.start_time} />
          <Field label="Players per group" name="group_size" type="number" defaultValue={value.group_size} />
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" name="shotgun" checked={shotgun} onChange={(e) => setShotgun(e.target.checked)} /> Shotgun start (every group starts at the same time on a different hole)
          </label>
          {!shotgun && (
            <>
              <Field label="Minutes between groups" name="interval_min" type="number" defaultValue={value.interval_min} />
              <div>
                <label className="label" htmlFor="start_tee">Starting hole</label>
                <select id="start_tee" name="start_tee" className="input" defaultValue={value.start_tee}>
                  {startTees.map((t) => (
                    <option key={t} value={t}>Hole {t}</option>
                  ))}
                </select>
              </div>
            </>
          )}
          {shotgun && <input type="hidden" name="interval_min" value={value.interval_min} />}
        </Group>
      )}
      {format === "matchplay" && <input type="hidden" name="start_time" value={value.start_time} />}

      <Group title="Prizes and sponsor">
        {format !== "matchplay" && (
          <div className="col-span-2">
            <label className="label" htmlFor="main_prize_first">A player wins only one main prize. If they could win both:</label>
            <select id="main_prize_first" name="main_prize_first" className="input" defaultValue={value.main_prize_first}>
              <option value="gross">Gross prize comes first</option>
              <option value="net">Net prize comes first</option>
            </select>
          </div>
        )}
        <Field label="Sponsor name (optional)" name="sponsor_name" defaultValue={value.sponsor_name ?? ""} />
        <div>
          <label className="label" htmlFor="logo">Sponsor logo (under 100 KB)</label>
          <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="block w-full text-sm" />
          {value.has_logo && (
            <label className="mt-1 flex items-center gap-2 text-xs text-neutral-600">
              <input type="checkbox" name="remove_logo" /> Remove the current logo
            </label>
          )}
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="notes">Notes for players (optional)</label>
          <textarea id="notes" name="notes" rows={2} className="input" defaultValue={value.notes ?? ""} placeholder="Dress code, prize giving time…" />
        </div>
      </Group>

      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : id ? "Save changes" : "Create competition"}</button>
    </form>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="card grid grid-cols-2 gap-3 p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({
  label,
  name,
  wide,
  ...rest
}: { label: string; name: string; wide?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} className="input" {...rest} />
    </div>
  );
}
