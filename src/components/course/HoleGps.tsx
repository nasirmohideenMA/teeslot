"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import {
  bearing,
  formatDistance,
  greenMiddle,
  haversine,
  holeBounds,
  holeDistances,
  HAZARD_TYPES,
  clubFromBag,
  playsLike,
  type BagClub,
  type HeightGrid,
  type HoleMap,
  type LatLng,
  type Unit,
  type Wind,
  WEAK_GPS_METRES,
  windWord,
} from "@/lib/course";
import { postPosition, setDistanceUnit, setShareLocation } from "@/lib/course-actions";
import type { LiveCard } from "@/lib/play-data";
import ScoreBar from "../play/ScoreBar";
import { makePlan, planKey, readSaved, writeSaved, type Plan } from "@/lib/plan";
import { ShotBar, useShots, type Mark } from "./ShotMarker";
import { dot, esc, GREEN_COLOUR, HAZARD_COLOURS, ll, pointUp, TEE_COLOUR, useLeafletMap } from "./leaflet";

type Fix = LatLng & { accuracy: number };

const POST_EVERY_MS = 30_000;
export default function HoleGps({
  slug,
  memberId,
  hole: mapHole,
  holes,
  teeName,
  par,
  prefs,
  today,
  card,
  scorePar,
  scoreSi,
  bag,
  heights,
  hcps,
  hcpNote,
  wind = null,
  temp = null,
}: {
  slug: string;
  memberId: string;
  hole: HoleMap;
  /** The tees the player is playing (first tee otherwise): used for distances away from the course. */
  teeName?: string | null;
  holes: HoleMap[];
  par: number | null;
  prefs: { unit: Unit; share: boolean };
  today: string;
  card: LiveCard | null;
  scorePar: number[] | null;
  scoreSi: number[] | null;
  bag: BagClub[];
  heights: HeightGrid | null;
  /** Course handicap by member id, for net scores and points on the card. */
  hcps: Record<string, number>;
  hcpNote?: string | null;
  /** Forecast wind for the course (null when the weather can't be had: plays-like then uses slope only). */
  wind?: Wind | null;
  temp?: number | null;
}) {
  const [unit, setUnit] = useState<Unit>(prefs.unit);
  const [share, setShare] = useState(prefs.share);
  const [fix, setFix] = useState<Fix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [tapped, setTapped] = useState<LatLng | null>(null);
  const [onHole, setOnHole] = useState<number | null>(null);
  // The player's own tee first, so "from the tee" and the hole length are from their tee.
  const hole = useMemo(() => {
    const i = teeName ? mapHole.tees.findIndex((t) => t.name.toLowerCase() === teeName.toLowerCase()) : -1;
    return i > 0 ? { ...mapHole, tees: [mapHole.tees[i], ...mapHole.tees.filter((_, j) => j !== i)] } : mapHole;
  }, [mapHole, teeName]);

  // ---- live position from the phone ----
  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGpsError("This phone or browser can't share its location.");
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setGpsError(null);
        setFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
      },
      (e) =>
        setGpsError(
          e.code === e.PERMISSION_DENIED
            ? "Location is blocked. Allow location for this site in your phone's settings to see live distances."
            : "Can't get your location yet. Distances are from the tee.",
        ),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  // ---- share position for pace of play, every 30 s while this screen is open ----
  const fixRef = useRef<Fix | null>(null);
  fixRef.current = fix;
  const hasFix = fix != null;
  useEffect(() => {
    if (!share || !hasFix) return;
    let stop = false;
    const send = () => {
      const f = fixRef.current;
      if (!f || stop) return;
      postPosition(slug, f)
        .then((r) => !stop && "hole" in r && setOnHole(r.hole))
        .catch(() => {});
    };
    send();
    const t = setInterval(send, POST_EVERY_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [share, hasFix, slug]);

  // A rough position (e.g. indoors, ±100 m) gives wrong numbers: measure from the tee until it improves.
  const good = fix && fix.accuracy <= WEAK_GPS_METRES ? fix : null;
  const dist = useMemo(() => holeDistances(hole, good, holes), [hole, good, holes]);
  const middle = greenMiddle(hole);
  const length = hole.tees[0] && middle ? haversine(hole.tees[0], middle) : null;
  const measure =
    tapped && dist.origin ? { toPoint: haversine(dist.origin, tapped), toGreen: middle ? haversine(tapped, middle) : null } : null;
  const hazards = [...dist.hazards].sort((a, b) => a.distance - b.distance);
  // Uphill plays longer, downhill shorter; the club is picked for the distance it plays.
  const plays = playsLike(dist.middle, dist.origin, middle, heights, wind);
  const club = clubFromBag(plays?.metres ?? dist.middle, bag);
  // Playing points for a par 4 or 5: the player's own (dragged on the map, kept on this phone) or worked out from the bag.
  // Anything going wrong here only hides the plan; the rest of the screen is unchanged.
  const teeKey = planKey(slug, hole.hole, hole.tees[0]?.name ?? "tee");
  const [saved, setSaved] = useState<LatLng[] | null>(null);
  useEffect(() => setSaved(readSaved(teeKey)), [teeKey]);
  const plan = useMemo<Plan | null>(() => {
    try {
      return makePlan({ hole, par, origin: dist.origin, fromTee: dist.fromTee, bag, heights, saved, wind });
    } catch {
      return null;
    }
  }, [hole, par, dist.origin, dist.fromTee, bag, heights, saved, wind]);
  const movePoint = (i: number, p: LatLng) => {
    if (!plan) return;
    const next = plan.points.map((q, j) => (j === i ? p : q));
    writeSaved(teeKey, next);
    setSaved(next);
  };
  const resetPlan = () => {
    writeSaved(teeKey, null);
    setSaved(null);
  };
  const playsToPoint = measure && tapped ? playsLike(measure.toPoint, dist.origin, tapped, heights, wind) : null;
  const clubToPoint = measure ? clubFromBag(playsToPoint?.metres ?? measure.toPoint, bag) : null;
  // Optional shot marking: only on the course with live GPS.
  const live = !dist.fromTee && good != null;
  const shots = useShots(slug, memberId, hole, today, live ? good : null);
  const n = hole.hole;
  const prev = n > 1 ? n - 1 : 18;
  const next = n < 18 ? n + 1 : 1;
  const mapped = new Set(holes.map((h) => h.hole));
  // Each hole opens at the top, with its number and distances in view.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [n]);

  const status = dist.fromTee
    ? fix && !good
      ? `GPS signal is weak (±${Math.round(fix.accuracy)} m), so distances are from the ${hole.tees[0]?.name ?? ""} tee for now.`
      : fix
        ? `You're not at the course, so distances are from the ${hole.tees[0]?.name ?? ""} tee.`
        : (gpsError ?? "Finding your location… distances are from the tee for now.")
    : `Live GPS ±${Math.round(good!.accuracy)} m`;

  return (
    <div className="-mx-4 -mt-5 sm:mx-auto sm:mt-0 sm:max-w-2xl">
      <div className="bg-white sm:rounded-t-2xl">
        <div className="flex items-center justify-between gap-2 px-3 pt-3">
          <HoleArrow href={`/${slug}/course/${prev}`} label="Previous hole" show={mapped.has(prev)} dir="prev" />
          <div className="text-center">
            <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Hole {n}</h1>
            <p className="text-sm font-medium text-muted">
              {par ? `Par ${par}` : ""}
              {par && length ? " · " : ""}
              {length ? formatDistance(length, unit) : ""}
            </p>
          </div>
          <HoleArrow href={`/${slug}/course/${next}`} label="Next hole" show={mapped.has(next)} dir="next" />
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-end px-4 pt-3 text-center" data-testid="green-distances">
          <Distance label="Front" m={dist.front} unit={unit} />
          <Distance label="Middle" m={dist.middle} unit={unit} big />
          <Distance label="Back" m={dist.back} unit={unit} />
        </div>

        {club && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 px-4 text-sm" data-testid="club">
            {plays && (
              <span className="rounded-full bg-sunken px-3 py-1.5" data-testid="plays-like">
                Plays like <strong>{formatDistance(plays.metres, unit)}</strong>{" "}
                <span className="text-muted">({playsParts(plays, unit)})</span>
              </span>
            )}
            <span className="rounded-full bg-brand-soft px-3 py-1.5 text-brand">
              Club <strong>{club}</strong>
            </span>
          </div>
        )}
        <p className="flex items-center justify-center gap-1.5 px-4 pt-2.5 pb-3 text-center text-xs text-muted" data-testid="gps-status">
          <span className={`size-2 shrink-0 rounded-full ${dist.fromTee ? "bg-amber-400" : "bg-green-500"}`} aria-hidden />
          {status}
        </p>
      </div>
      {hole.source === "estimate" && (
        <p className="border-t border-amber-100 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900" data-testid="estimate">
          Rough map traced from a satellite photo: distances can be out by 20 to 30 yards until the club checks this hole.
        </p>
      )}

      <div className="relative">
        <HoleMapView
          hole={hole}
          origin={dist.origin}
          player={dist.fromTee ? null : good}
          tapped={tapped}
          onTap={setTapped}
          marks={shots.marks}
          tee={shots.marks.length ? shots.tee : null}
          plan={plan?.points ?? null}
          onMovePoint={movePoint}
        />
        {measure ? (
          <div
            className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-white/95 py-2 pr-2 pl-4 text-sm shadow-[var(--shadow-raised)] backdrop-blur"
            data-testid="measure"
          >
            <span className="min-w-0">
              To that point <strong className="text-base">{formatDistance(measure.toPoint, unit)}</strong>
              {clubToPoint && <span className="text-muted"> ({clubToPoint})</span>}
              {measure.toGreen != null && (
                <span className="block text-xs text-muted">
                  Then to green <strong className="text-ink">{formatDistance(measure.toGreen, unit)}</strong>
                </span>
              )}
            </span>
            <button
              type="button"
              aria-label="Clear"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sunken text-lg text-muted"
              onClick={() => setTapped(null)}
            >
              ×
            </button>
          </div>
        ) : (
          <p className="pointer-events-none absolute top-3 right-3 z-10">
            <span className="rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium text-white">Tap to measure</span>
          </p>
        )}
        {!measure && wind && hole.tees[0] && middle && <WindChip wind={wind} temp={temp} from={hole.tees[0]} to={middle} />}
      </div>
      {(live || shots.marks.length > 0) && <ShotBar shots={shots} bag={bag} unit={unit} />}
      {plan && <PlanCard plan={plan} unit={unit} onReset={resetPlan} />}

      <div className="space-y-3 px-4 py-4 sm:px-0">
        {hazards.length > 0 && (
          <section className="list" data-testid="hazards">
            {hazards.map((z, i) => (
              <div key={i} className="flex min-h-12 items-center justify-between gap-2 px-4 py-2">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="size-3 shrink-0 rounded-full ring-2 ring-white" style={{ background: HAZARD_COLOURS[z.type], boxShadow: "0 0 0 1px rgba(0,0,0,.15)" }} />
                  <span className="truncate">
                    {z.label}
                    <span className="sr-only"> ({HAZARD_TYPES[z.type]})</span>
                  </span>
                </span>
                <strong className="shrink-0 text-lg tabular-nums">{formatDistance(z.distance, unit)}</strong>
              </div>
            ))}
          </section>
        )}

        <details className="fold card px-4" data-testid="hole-settings">
          <summary>
            <span>
              Settings
              <span className="ml-2 text-sm font-normal text-muted">
                {unit === "yd" ? "Yards" : "Metres"}
                {share ? " · sharing location" : ""}
              </span>
            </span>
          </summary>
          <div className="space-y-4 pb-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span>Distances in</span>
              <div className="seg w-44">
                {(["yd", "m"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => {
                      setUnit(u);
                      setDistanceUnit(slug, u).catch(() => {});
                    }}
                  >
                    {u === "yd" ? "Yards" : "Metres"}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-start justify-between gap-3">
              <span>
                Share my location with the club
                <span className="block text-xs text-muted">
                  Helps the desk keep play moving. Only sent while this screen is open; kept for one day.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="mt-1 h-5 w-5 accent-[var(--brand)]"
                checked={share}
                onChange={(e) => {
                  const on = e.target.checked;
                  setShare(on);
                  if (!on) setOnHole(null);
                  setShareLocation(slug, on).catch(() => {});
                }}
              />
            </label>
          </div>
        </details>
        {share && (
          <p className="px-1 text-xs text-green-800" data-testid="sharing">
            Sharing your location{onHole ? ` · the club sees you on hole ${onHole}` : ""}.
          </p>
        )}

        <p className="text-center">
          <Link href={`/${slug}/course`} className="inline-flex min-h-11 items-center text-sm font-medium text-brand">
            All holes
          </Link>
        </p>
      </div>
      {scorePar && scoreSi && <ScoreBar slug={slug} memberId={memberId} hole={n} par={scorePar} si={scoreSi} initial={card} hcps={hcps} hcpNote={hcpNote} />}
    </div>
  );
}

export function HoleArrow({ href, label, show, dir }: { href: string; label: string; show: boolean; dir: "prev" | "next" }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={`flex size-12 items-center justify-center rounded-full border border-line-strong bg-white text-ink shadow-[var(--shadow-card)] active:bg-sunken ${show ? "" : "invisible"}`}
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={dir === "prev" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </Link>
  );
}

function Distance({ label, m, unit, big }: { label: string; m: number | null; unit: Unit; big?: boolean }) {
  const [v, u] = formatDistance(m, unit).split(" ");
  return (
    <div className={big ? "px-5" : ""}>
      <div className={`text-[11px] font-semibold tracking-wider uppercase ${big ? "text-brand" : "text-muted"}`}>{label}</div>
      <div
        className={`leading-none font-bold tracking-tight tabular-nums ${big ? "mt-1 text-[4.25rem] text-ink" : "mt-1.5 pb-1.5 text-[2rem] text-neutral-700"}`}
        data-testid={`dist-${label.toLowerCase()}`}
      >
        {v}
        {u && <span className={`ml-0.5 font-medium tracking-normal text-muted ${big ? "text-base" : "text-sm"}`}>{u}</span>}
      </div>
    </div>
  );
}

function HoleMapView({
  hole,
  origin,
  player,
  tapped,
  onTap,
  marks,
  tee,
  plan,
  onMovePoint,
}: {
  hole: HoleMap;
  origin: LatLng | null;
  player: Fix | null;
  tapped: LatLng | null;
  onTap: (p: LatLng) => void;
  marks: Mark[];
  tee: LatLng | null;
  plan: LatLng[] | null;
  onMovePoint: (i: number, p: LatLng) => void;
}) {
  const moveRef = useRef(onMovePoint);
  moveRef.current = onMovePoint;
  const el = useRef<HTMLDivElement>(null);
  const start = greenMiddle(hole) ?? hole.tees[0] ?? { lat: 0, lng: 0 };
  const ready = useLeafletMap(el, start, 17, { rotate: true });
  const fixed = useRef<Leaflet.LayerGroup | null>(null);
  const live = useRef<Leaflet.LayerGroup | null>(null);
  const tapRef = useRef(onTap);
  tapRef.current = onTap;

  // The hole itself: drawn once.
  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    // Pinch to zoom; the +/- buttons would only crowd a small screen.
    map.zoomControl?.remove();
    const g = L.layerGroup().addTo(map);
    fixed.current = g;
    live.current = L.layerGroup().addTo(map);
    const mid = greenMiddle(hole);
    const corners = hole.hazards.filter((z) => z.type === "dogleg");
    if (hole.tees[0] && mid)
      L.polyline([hole.tees[0], ...corners, mid].map(ll), { color: "#fff", weight: 2, opacity: 0.7, dashArray: "4 6" }).addTo(g);
    for (const t of hole.tees)
      L.marker(ll(t), { icon: dot(L, TEE_COLOUR, "T", 20, "#111"), keyboard: false }).bindTooltip(esc(`${t.name} tee`)).addTo(g);
    for (const k of ["front", "back"] as const) {
      const p = hole.green[k];
      if (p) L.marker(ll(p), { icon: dot(L, GREEN_COLOUR, "", 12), keyboard: false }).bindTooltip(`Green ${k}`).addTo(g);
    }
    if (mid) L.marker(ll(mid), { icon: dot(L, GREEN_COLOUR, "⚑", 24), keyboard: false }).bindTooltip("Middle of green").addTo(g);
    for (const z of hole.hazards)
      L.marker(ll(z), { icon: dot(L, HAZARD_COLOURS[z.type], "", 14), keyboard: false }).bindTooltip(esc(z.label)).addTo(g);
    // Tee at the bottom, green at the top, like a yardage book.
    const b = holeBounds(hole);
    if (hole.tees[0] && mid) pointUp(map, bearing(hole.tees[0], mid));
    if (b) map.fitBounds([ll(b[0]), ll(b[1])], { padding: [30, 30], maxZoom: 18 });
    map.on("click", (e: Leaflet.LeafletMouseEvent) => tapRef.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
    return () => {
      g.remove();
      live.current?.remove();
      map.off("click");
    };
  }, [ready, hole]);

  // The player and the measuring line: redrawn as they change.
  useEffect(() => {
    if (!ready || !live.current) return;
    const { L } = ready;
    const g = live.current;
    g.clearLayers();
    if (player) {
      L.circle(ll(player), { radius: player.accuracy, color: "#3b82f6", weight: 1, fillOpacity: 0.15 }).addTo(g);
      L.marker(ll(player), { icon: dot(L, "#2563eb", "", 16), keyboard: false }).bindTooltip("You").addTo(g);
    }
    // Shots the player marked on this hole: white dots joined from where they teed off.
    if (marks.length) {
      const path = [tee, ...marks.map((m) => m.at)].filter(Boolean).map((p) => ll(p!));
      if (path.length > 1) L.polyline(path, { color: "#fff", weight: 2, opacity: 0.9 }).addTo(g);
      marks.forEach((m, i) =>
        L.marker(ll(m.at), { icon: dot(L, "#fff", String(i + 1), 16, "#111"), keyboard: false }).addTo(g),
      );
    }
    const mid = greenMiddle(hole);
    if (tapped) {
      const line = [origin, tapped, mid].filter(Boolean).map((p) => ll(p!));
      L.polyline(line, { color: "#facc15", weight: 3 }).addTo(g);
      L.marker(ll(tapped), { icon: dot(L, "#facc15", "", 14), keyboard: false }).addTo(g);
    }
  }, [ready, player, tapped, origin, hole, marks, tee]);

  // Playing points: numbered rings joined by a line from the player (or tee) to the green. Drag one to move it.
  const planLayer = useRef<Leaflet.LayerGroup | null>(null);
  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    const g = L.layerGroup().addTo(map);
    planLayer.current = g;
    try {
      const mid = greenMiddle(hole);
      if (plan?.length && origin && mid) {
        L.polyline([origin, ...plan, mid].map(ll), { color: "#fff", weight: 2.5, opacity: 0.85, interactive: false }).addTo(g);
        plan.forEach((p, i) => {
          const m = L.marker(ll(p), {
            icon: dot(L, "#fff", String(i + 1), 28, "var(--brand, #1f6f43)"),
            draggable: true,
            keyboard: false,
            zIndexOffset: 500,
          }).addTo(g);
          m.on("dragend", () => {
            const q = m.getLatLng();
            moveRef.current(i, { lat: q.lat, lng: q.lng });
          });
        });
      }
    } catch {
      g.clearLayers(); // never let the plan break the map
    }
    return () => {
      g.remove();
    };
  }, [ready, plan, origin, hole]);

  return (
    <div ref={el} className="relative z-0 h-[54dvh] min-h-80 w-full bg-neutral-800" data-testid="hole-map" aria-label={`Map of hole ${hole.hole}`} />
  );
}

/** The plan under the map: each shot's distance, club and plays-like, and what is left to the green. */
function PlanCard({ plan, unit, onReset }: { plan: Plan; unit: Unit; onReset: () => void }) {
  return (
    <section className="border-b border-line bg-white px-4 pt-3 pb-2" data-testid="plan">
      <div className="flex items-center justify-between">
        <h2 className="eyebrow text-muted">Plan</h2>
        {plan.custom ? (
          <button type="button" className="btn-ghost btn-sm -mr-2" onClick={onReset} data-testid="plan-reset">
            Reset
          </button>
        ) : (
          <span className="text-xs text-faint">Drag a number to move it</span>
        )}
      </div>
      <ol className="mt-1 divide-y divide-line/70">
        {plan.shots.map((x, i) => (
          <li key={i} className="flex min-h-12 items-center gap-3 py-1.5" data-testid="plan-shot">
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${x.green ? "bg-brand text-white" : "border-2 border-brand text-brand"}`}
              aria-hidden
            >
              {x.green ? "⚑" : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block">
                <strong className="num text-lg">{formatDistance(x.metres, unit)}</strong>
                {x.club && <span className="ml-2 font-medium text-brand">{x.club}</span>}
              </span>
              {x.plays && (
                <span className="block text-xs text-muted">
                  Plays like {formatDistance(x.plays.metres, unit)} ({playsParts(x.plays, unit)})
                </span>
              )}
            </span>
            <span className="num shrink-0 text-right text-sm text-muted">{x.green ? "Green" : `${formatDistance(x.left, unit)} left`}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What made up a plays-like number, in the player's unit: "wind +11, downhill −16". */
function playsParts(p: { rise: number; wind: number }, unit: Unit): string {
  const n = (m: number) => Math.round(unit === "yd" ? m / 0.9144 : m);
  const sign = (v: number) => (v > 0 ? `+${v}` : `−${Math.abs(v)}`);
  const parts: string[] = [];
  if (p.wind && n(p.wind)) parts.push(`wind ${sign(n(p.wind))}`);
  if (p.rise && n(p.rise)) parts.push(`${p.rise > 0 ? "uphill" : "downhill"} ${sign(n(p.rise))}`);
  return parts.join(", ");
}

/**
 * Forecast wind for the area, drawn for this hole as the map shows it (tee at the bottom, green at the top):
 * the arrow points the way the wind blows. Speed is rounded to 5 km/h; it is a forecast, not a reading on the course.
 */
function WindChip({ wind, temp, from, to }: { wind: Wind; temp: number | null; from: LatLng; to: LatLng }) {
  const turn = (wind.fromDeg + 180 - bearing(from, to) + 360) % 360;
  const kmh = Math.round(wind.kmh / 5) * 5;
  const word = windWord(wind, from, to);
  return (
    <p
      className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full bg-black/55 py-1 pr-3 pl-1.5 text-xs font-medium text-white"
      data-testid="wind"
      aria-label={`Wind ${kmh} km/h, ${word}${temp != null ? `, ${temp} degrees` : ""}`}
    >
      {word === "Calm" ? (
        <span className="px-1">Calm</span>
      ) : (
        <>
          <svg viewBox="0 0 24 24" className="size-5" style={{ transform: `rotate(${turn}deg)` }} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 20V4M6 10l6-6 6 6" />
          </svg>
          <span>
            {kmh} km/h · {word}
          </span>
        </>
      )}
      {temp != null && <span className="text-white/75">· {temp}°</span>}
    </p>
  );
}
