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
  WEAK_GPS_METRES,
} from "@/lib/course";
import { postPosition, setDistanceUnit, setShareLocation } from "@/lib/course-actions";
import type { LiveCard } from "@/lib/play-data";
import ScoreBar from "../play/ScoreBar";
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
  const plays = playsLike(dist.middle, dist.origin, middle, heights);
  const club = clubFromBag(plays?.metres ?? dist.middle, bag);
  const playsToPoint = measure && tapped ? playsLike(measure.toPoint, dist.origin, tapped, heights) : null;
  const clubToPoint = measure ? clubFromBag(playsToPoint?.metres ?? measure.toPoint, bag) : null;
  // Optional shot marking: only on the course with live GPS.
  const live = !dist.fromTee && good != null;
  const shots = useShots(slug, memberId, hole, today, live ? good : null);
  const n = hole.hole;
  const prev = n > 1 ? n - 1 : 18;
  const next = n < 18 ? n + 1 : 1;
  const mapped = new Set(holes.map((h) => h.hole));

  return (
    <div className="-mx-4 -mt-5 sm:mx-auto sm:mt-0 sm:max-w-2xl">
      <div className="flex items-center justify-between gap-2 bg-white px-4 py-2 sm:rounded-t-xl">
        <Link href={`/${slug}/course/${prev}`} aria-label="Previous hole" className={`btn-quiet ${mapped.has(prev) ? "" : "invisible"}`}>
          ‹
        </Link>
        <div className="text-center">
          <h1 className="text-lg font-semibold">Hole {n}</h1>
          <p className="text-xs text-neutral-500">
            {par ? `Par ${par}` : ""}
            {par && length ? " · " : ""}
            {length ? formatDistance(length, unit) : ""}
          </p>
        </div>
        <Link href={`/${slug}/course/${next}`} aria-label="Next hole" className={`btn-quiet ${mapped.has(next) ? "" : "invisible"}`}>
          ›
        </Link>
      </div>

      <div className="grid grid-cols-3 border-y border-neutral-200 bg-white text-center" data-testid="green-distances">
        <Distance label="Front" m={dist.front} unit={unit} />
        <Distance label="Middle" m={dist.middle} unit={unit} big />
        <Distance label="Back" m={dist.back} unit={unit} />
      </div>
      {club && (
        <p className="bg-white px-4 pt-2 text-center text-sm" data-testid="club">
          {plays && (
            <span data-testid="plays-like">
              Plays like <strong>{formatDistance(plays.metres, unit)}</strong> ({plays.rise > 0 ? "uphill" : "downhill"} {Math.round(Math.abs(plays.rise))} m) ·{" "}
            </span>
          )}
          Club <strong>{club}</strong>
        </p>
      )}
      <p className="bg-white px-4 pb-2 pt-1 text-center text-xs text-neutral-500" data-testid="gps-status">
        {dist.fromTee
          ? fix && !good
            ? `GPS signal is weak (±${Math.round(fix.accuracy)} m), so distances are from the ${hole.tees[0]?.name ?? ""} tee for now.`
            : fix
            ? `You're not at the course, so distances are from the ${hole.tees[0]?.name ?? ""} tee.`
            : (gpsError ?? "Finding your location… distances are from the tee for now.")
          : `Live from your position · GPS ±${Math.round(good!.accuracy)} m`}
      </p>
      {hole.source === "estimate" && (
        <p className="bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900" data-testid="estimate">
          Rough map traced from a satellite photo. Distances can be out by 20 to 30 yards until the club checks this hole on the course.
        </p>
      )}

      <HoleMapView
        hole={hole}
        origin={dist.origin}
        player={dist.fromTee ? null : good}
        tapped={tapped}
        onTap={setTapped}
        marks={shots.marks}
        tee={shots.marks.length ? shots.tee : null}
      />

      {measure ? (
        <div className="flex items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-sm" data-testid="measure">
          <span>
            To that point <strong>{formatDistance(measure.toPoint, unit)}</strong>
            {clubToPoint && <> ({clubToPoint})</>}
            {measure.toGreen != null && (
              <>
                {" "}· then to green <strong>{formatDistance(measure.toGreen, unit)}</strong>
              </>
            )}
          </span>
          <button className="text-neutral-600 underline" onClick={() => setTapped(null)}>
            Clear
          </button>
        </div>
      ) : (
        <p className="bg-white px-4 py-2 text-center text-xs text-neutral-500">Tap the map to measure to any point and get a club for it.</p>
      )}
      {(live || shots.marks.length > 0) && <ShotBar shots={shots} bag={bag} unit={unit} />}

      <div className="space-y-4 px-4 py-4 sm:px-0">
        {hazards.length > 0 && (
          <section className="card divide-y divide-neutral-100" data-testid="hazards">
            {hazards.map((z, i) => (
              <div key={i} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded-full" style={{ background: HAZARD_COLOURS[z.type] }} />
                  <span>
                    {z.label}
                    <span className="sr-only"> ({HAZARD_TYPES[z.type]})</span>
                  </span>
                </span>
                <strong>{formatDistance(z.distance, unit)}</strong>
              </div>
            ))}
          </section>
        )}


        <section className="card space-y-3 p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>Distances in</span>
            <div className="flex overflow-hidden rounded-lg border border-neutral-300">
              {(["yd", "m"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={unit === u}
                  onClick={() => {
                    setUnit(u);
                    setDistanceUnit(slug, u).catch(() => {});
                  }}
                  className={`px-3 py-1.5 ${unit === u ? "bg-brand text-white" : "bg-white"}`}
                >
                  {u === "yd" ? "Yards" : "Metres"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Suggested clubs use your bag</span>
            <Link href={`/${slug}/bag`} className="btn-quiet" data-testid="my-bag">My bag</Link>
          </div>
          <label className="flex items-start justify-between gap-3">
            <span>
              Share my location with the club
              <span className="block text-xs text-neutral-500">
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
          {share && (
            <p className="text-xs text-green-800" data-testid="sharing">
              Sharing your location{onHole ? ` · the club sees you on hole ${onHole}` : ""}.
            </p>
          )}
        </section>

        <p className="text-center text-sm">
          <Link href={`/${slug}/course`} className="text-neutral-600 underline">
            All holes
          </Link>
        </p>
      </div>
      {scorePar && scoreSi && <ScoreBar slug={slug} memberId={memberId} hole={n} par={scorePar} si={scoreSi} initial={card} />}
    </div>
  );
}

function Distance({ label, m, unit, big }: { label: string; m: number | null; unit: Unit; big?: boolean }) {
  const [v, u] = formatDistance(m, unit).split(" ");
  return (
    <div className={`py-2 ${big ? "bg-brand/5" : ""}`}>
      <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={big ? "text-4xl font-bold" : "text-2xl font-semibold"} data-testid={`dist-${label.toLowerCase()}`}>
        {v}
        {u && <span className="ml-0.5 text-sm font-normal text-neutral-500">{u}</span>}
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
}: {
  hole: HoleMap;
  origin: LatLng | null;
  player: Fix | null;
  tapped: LatLng | null;
  onTap: (p: LatLng) => void;
  marks: Mark[];
  tee: LatLng | null;
}) {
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

  return (
    <div ref={el} className="relative z-0 h-[52dvh] min-h-72 w-full bg-neutral-800" data-testid="hole-map" aria-label={`Map of hole ${hole.hole}`} />
  );
}
