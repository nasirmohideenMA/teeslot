"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type * as Leaflet from "leaflet";
import {
  greenFromMiddle,
  greenMiddle,
  haversine,
  holeBounds,
  HAZARD_TYPES,
  parseCourse,
  walkProblem,
  type HazardType,
  type HoleMap,
  type LatLng,
} from "@/lib/course";
import { importCourse, saveHoleMap } from "@/lib/course-actions";
import type { FormState } from "@/lib/actions";
import { Message } from "../Message";
import { dot, esc, GREEN_COLOUR, HAZARD_COLOURS, ll, TEE_COLOUR, useLeafletMap } from "./leaflet";

type Mode = "tee" | "front" | "middle" | "back" | "hazard";
const MODES: [Mode, string][] = [
  ["tee", "Tee"],
  ["front", "Green front"],
  ["middle", "Green middle"],
  ["back", "Green back"],
  ["hazard", "Hazard"],
];

const empty = (hole: number): HoleMap => ({ hole, tees: [], green: { front: null, middle: null, back: null }, hazards: [] });

/** What a walk step records: one of the club's tees, or the middle of the green. */
type Target = { kind: "tee"; name: string } | { kind: "green" };

export default function CourseEditor({
  slug,
  initial,
  paceMinutes,
  teeNames = ["White"],
}: {
  slug: string;
  initial: HoleMap[];
  paceMinutes: number;
  teeNames?: string[];
}) {
  const [holes, setHoles] = useState<Record<number, HoleMap>>(() =>
    Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, initial.find((h) => h.hole === i + 1) ?? empty(i + 1)])),
  );
  const [dirty, setDirty] = useState<Set<number>>(new Set());
  const [sel, setSel] = useState(1);
  const [mode, setMode] = useState<Mode>("tee");
  const [teeName, setTeeName] = useState(teeNames[0] ?? "White");
  const [hType, setHType] = useState<HazardType>("bunker");
  const [hLabel, setHLabel] = useState("");
  const [msg, setMsg] = useState<FormState>(undefined);
  const [saving, startSaving] = useTransition();
  const [goTo, setGoTo] = useState("");
  const [walked, setWalked] = useState<Set<number>>(new Set());
  const [gps, setGps] = useState<{ busy: boolean; text: string } | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<Set<string>>(new Set());
  // The hole as it was before the last walk reading, so a wrong tap can be taken back.
  const [undoWalk, setUndoWalk] = useState<{ before: HoleMap; key: string } | null>(null);
  // When each hole was last saved on the server, so an old draft is never put over newer work.
  const base = useRef<Record<number, string>>(Object.fromEntries(initial.map((h) => [h.hole, h.updatedAt ?? ""])));
  const holesRef = useRef(holes);
  holesRef.current = holes;
  const draftKey = `course-draft:${slug}`;
  const resaveKey = `course-resave:${slug}`;

  // Unsaved changes are kept on this device, so a reload (e.g. after an app update) never loses them.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) ?? "{}") as Record<string, HoleMap & { base?: string }>;
      const resave = sessionStorage.getItem(resaveKey) === "1";
      sessionStorage.removeItem(resaveKey);
      // A draft made before the hole was saved again (e.g. on another device) is out of date: drop it.
      const back = Object.values(saved).filter(
        (h) => h && h.hole >= 1 && h.hole <= 18 && (h.base ?? "") === (initial.find((x) => x.hole === h.hole)?.updatedAt ?? ""),
      );
      if (!back.length) return localStorage.removeItem(draftKey);
      setHoles((all) => ({ ...all, ...Object.fromEntries(back.map((h) => [h.hole, h])) }));
      setDirty(new Set(back.map((h) => h.hole)));
      setSel(back[0].hole);
      if (resave) saveAll(back);
      else setMsg({ ok: `Your unsaved changes are back (hole ${back.map((h) => h.hole).join(", ")}). Tap Save.` });
    } catch {
      localStorage.removeItem(draftKey);
    }
    // Once, when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const drafts = Object.fromEntries([...dirty].map((n) => [n, { ...holes[n], base: base.current[n] ?? "" }]));
    if (dirty.size) localStorage.setItem(draftKey, JSON.stringify(drafts));
    else localStorage.removeItem(draftKey);
  }, [dirty, holes, draftKey]);
  const hole = holes[sel];

  /** Walk mode: stand on the spot, hold still, tap. The point is recorded with the phone's GPS and the hole saved. */
  const recordHere = (target: Target) => {
    const n = sel;
    const key = `${n}:${target.kind === "tee" ? target.name : "green"}`;
    if (!("geolocation" in navigator)) return setGps({ busy: false, text: "This device has no GPS." });
    const fixes: { lat: number; lng: number; acc: number }[] = [];
    setRecording(key);
    setGps({ busy: true, text: "Hold still, finding your position…" });
    let id = 0;
    const finish = () => {
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      setRecording(null);
      if (!fixes.length) return setGps({ busy: false, text: "No GPS fix, nothing saved. Step into the open and try again." });
      // Average the best readings.
      const best = Math.min(...fixes.map((f) => f.acc));
      const good = fixes.filter((f) => f.acc <= best * 1.5);
      const p = {
        lat: Math.round((good.reduce((a, f) => a + f.lat, 0) / good.length) * 1e7) / 1e7,
        lng: Math.round((good.reduce((a, f) => a + f.lng, 0) / good.length) * 1e7) / 1e7,
      };
      const problem = walkProblem(best, p, Object.values(holesRef.current));
      if (problem) return setGps({ busy: false, text: problem });
      const before = holesRef.current[n];
      const h: HoleMap = { ...structuredClone(before), source: "walk" };
      if (target.kind === "tee") {
        const i = h.tees.findIndex((t) => t.name.toLowerCase() === target.name.toLowerCase());
        if (i >= 0) h.tees[i] = { name: h.tees[i].name, ...p };
        else h.tees.push({ name: target.name, ...p });
      } else {
        h.green = greenFromMiddle(h, p);
      }
      update(h);
      setWalked((w) => new Set(w).add(n));
      setRecorded((r) => new Set(r).add(key));
      setUndoWalk({ before, key });
      save(h, true);
      setGps({
        busy: false,
        text: `Saved to within about ${Math.round(best)} m.${best > 10 ? " That is rough; try again in a more open spot." : ""}`,
      });
    };
    const timer = setTimeout(finish, 15_000);
    id = navigator.geolocation.watchPosition(
      (pos) => {
        fixes.push({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy });
        setGps({ busy: true, text: `Hold still… GPS ±${Math.round(pos.coords.accuracy)} m` });
        if (fixes.filter((f) => f.acc <= 6).length >= 4) finish();
      },
      (e) => {
        // A slow or lost signal after some readings: use what we have.
        if (e.code !== e.PERMISSION_DENIED && fixes.length) return finish();
        if (e.code !== e.PERMISSION_DENIED) return; // keep listening until the 15 s are up
        navigator.geolocation.clearWatch(id);
        clearTimeout(timer);
        setRecording(null);
        setGps({ busy: false, text: "Location is off. Allow location for this site and try again." });
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  };

  const update = (h: HoleMap) => {
    setHoles((all) => ({ ...all, [h.hole]: h }));
    setDirty((d) => new Set(d).add(h.hole));
    setMsg(undefined);
  };

  const place = (p: LatLng) => {
    const h = structuredClone(holes[sel]);
    if (mode === "tee") {
      const name = teeName.trim() || "Tee";
      const i = h.tees.findIndex((t) => t.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) h.tees[i] = { name, ...p };
      else h.tees.push({ name, ...p });
    } else if (mode === "hazard") {
      h.hazards.push({ type: hType, label: hLabel.trim() || HAZARD_TYPES[hType], ...p });
      setHLabel("");
    } else {
      h.green[mode] = p;
      // Move on to the next green point, which is the usual order of work.
      setMode(mode === "front" ? "middle" : mode === "middle" ? "back" : "hazard");
    }
    update(h);
  };

  const save = (h: HoleMap, onWalk = walked.has(h.hole)) =>
    startSaving(async () => {
      let r: Awaited<ReturnType<typeof saveHoleMap>>;
      try {
        r = await saveHoleMap(slug, h, onWalk);
      } catch (e) {
        // A new version of the app went live while this page was open: reload, then save again by itself.
        // The changes are kept on the device meanwhile.
        if (navigator.onLine && /Server Action|failed-to-find/i.test(String((e as Error)?.message ?? e))) {
          setMsg({ ok: "The app was just updated. Saving again in a moment…" });
          sessionStorage.setItem(resaveKey, "1");
          setTimeout(() => location.reload(), 800);
        } else {
          setMsg({ error: "Not saved: no connection. Your changes are kept on this phone. Tap Save again when you have signal." });
        }
        return;
      }
      setMsg(r);
      if (r?.ok) {
        base.current[h.hole] = r.updatedAt ?? "";
        setDirty((d) => { const n = new Set(d); n.delete(h.hole); return n; });
        setHoles((all) => ({ ...all, [h.hole]: { ...all[h.hole], source: onWalk ? "walk" : "map" } }));
      }
    });

  /** Save several holes one after another (after an app update, or "Save all"). */
  const saveAll = (list: HoleMap[]) =>
    startSaving(async () => {
      const done: number[] = [];
      for (const h of list) {
        try {
          const r = await saveHoleMap(slug, h, h.source === "walk");
          if (!r?.ok) {
            setMsg(r);
            break;
          }
          done.push(h.hole);
          base.current[h.hole] = r.updatedAt ?? "";
        } catch {
          setMsg({ error: "Not saved: no connection. Your changes are kept on this phone. Tap Save again when you have signal." });
          break;
        }
      }
      if (done.length) {
        setDirty((d) => new Set([...d].filter((n) => !done.includes(n))));
        if (done.length === list.length) setMsg({ ok: done.length === 1 ? `Hole ${done[0]} saved.` : `Holes ${done.join(", ")} saved.` });
      }
    });

  const exportJson = () => {
    const data = { version: 1, club: slug, paceMinutes, holes: Object.values(holes).filter((h) => holeBounds(h)) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-course.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (f: File) => {
    const text = await f.text();
    startSaving(async () => {
      const r = await importCourse(slug, text);
      setMsg(r);
      if (r?.ok) {
        const c = parseCourse(JSON.parse(text));
        if (typeof c !== "string") {
          const loaded = c.holes.map((h) => h.hole);
          setHoles((all) => ({ ...all, ...Object.fromEntries(c.holes.map((h) => [h.hole, h])) }));
          setDirty((d) => new Set([...d].filter((n) => !loaded.includes(n))));
          // The loaded holes are now newer than any draft of them; reopen to pick up their save times.
          setTimeout(() => location.reload(), 1500);
        }
      }
    });
  };

  const mid = greenMiddle(hole);
  const length = hole.tees[0] && mid ? haversine(hole.tees[0], mid) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <div>
        <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label="Holes">
          {Array.from({ length: 18 }, (_, i) => i + 1).map((n) => {
            const h = holes[n];
            const done = h.tees.length > 0 && greenMiddle(h);
            return (
              <button
                key={n}
                type="button"
                role="tab"
                aria-selected={n === sel}
                onClick={() => setSel(n)}
                className={`h-9 w-9 rounded-lg border text-sm ${
                  n === sel ? "border-brand bg-brand text-white" : done ? "border-green-600 bg-green-50" : "border-neutral-300 bg-white"
                }`}
                title={done ? `Hole ${n} mapped` : `Hole ${n} not mapped yet`}
              >
                {n}
                {dirty.has(n) ? "*" : ""}
              </button>
            );
          })}
        </div>
        <div className="card mb-3 space-y-2 p-3" data-testid="walk">
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="btn-quiet px-3" disabled={sel === 1} onClick={() => setSel(sel - 1)} aria-label="Previous hole">‹</button>
            <h2 className="font-semibold">Walk hole {sel}</h2>
            <button type="button" className="btn-quiet px-3" disabled={sel === 18} onClick={() => setSel(sel + 1)} aria-label="Next hole">›</button>
          </div>
          <p className="text-xs text-neutral-600">On the course: stand on the spot, hold the phone still and tap. Each tap saves the hole.</p>
          {[...teeNames.map((name) => ({ kind: "tee", name }) as Target), { kind: "green" } as Target].map((t) => {
            const key = `${sel}:${t.kind === "tee" ? t.name : "green"}`;
            const label = t.kind === "tee" ? `${t.name} tee` : "Middle of the green";
            return (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="text-sm">
                  {label}
                  {recorded.has(key) && <span className="ml-1 text-green-700"> ✓</span>}
                </span>
                <button
                  type="button"
                  className="btn px-4 py-2"
                  disabled={!!recording || saving}
                  onClick={() => recordHere(t)}
                  data-testid={`record-${t.kind === "tee" ? t.name.toLowerCase() : "green"}`}
                >
                  {recording === key ? "Recording…" : "Record here"}
                </button>
              </div>
            );
          })}
          {gps && (
            <p className="text-xs text-green-900" data-testid="gps-text">
              {gps.text}
              {undoWalk && !gps.busy && undoWalk.key.startsWith(`${sel}:`) && gps.text.startsWith("Saved") && (
                <button
                  type="button"
                  className="ml-2 underline"
                  disabled={saving}
                  data-testid="undo-walk"
                  onClick={() => {
                    const b = undoWalk.before;
                    setUndoWalk(null);
                    setRecorded((r) => { const x = new Set(r); x.delete(undoWalk.key); return x; });
                    update(b);
                    save(b, b.source === "walk");
                    setGps({ busy: false, text: "Taken back." });
                  }}
                >
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
        <EditorMap holes={holes} sel={sel} onPlace={place} onMove={update} goTo={goTo} />
        <p className="mt-1 text-xs text-neutral-500">
          At a desk: choose what to place, then tap the map. Drag a marker to move it. Imagery: Esri World Imagery.
        </p>
      </div>

      <div className="space-y-4">
        <div className="card space-y-3 p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Hole {sel}</h2>
            <span className="text-sm text-neutral-500">{length ? `${Math.round(length / 0.9144)} yd tee to middle` : ""}</span>
          </div>
          {hole.source === "estimate" && !dirty.has(sel) && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900" data-testid="estimate">
              Rough positions traced from a satellite photo. Drag them onto the right spots, or record them on a course walk, then save.
            </p>
          )}
          {hole.source === "walk" && !dirty.has(sel) && <p className="text-xs text-green-800">Recorded on a course walk.</p>}
          <div>
            <span className="label">Tap the map to place</span>
            <div className="flex flex-wrap gap-1">
              {MODES.map(([m, l]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-lg border px-2.5 py-1.5 text-sm ${mode === m ? "border-brand bg-brand text-white" : "border-neutral-300 bg-white"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          {mode === "tee" && (
            <div>
              <label className="label" htmlFor="tee-name">Tee name</label>
              <input id="tee-name" className="input" list="tee-names" value={teeName} onChange={(e) => setTeeName(e.target.value)} placeholder="White" />
              <datalist id="tee-names">{teeNames.map((n) => <option key={n} value={n} />)}</datalist>
              <p className="mt-1 text-xs text-neutral-500">Place the back tee first: it is used when a player is away from the course.</p>
            </div>
          )}
          {mode === "hazard" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="h-type">Type</label>
                <select id="h-type" className="input" value={hType} onChange={(e) => setHType(e.target.value as HazardType)}>
                  {(Object.keys(HAZARD_TYPES) as HazardType[]).map((t) => (
                    <option key={t} value={t}>{HAZARD_TYPES[t]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="h-label">Name</label>
                <input id="h-label" className="input" value={hLabel} onChange={(e) => setHLabel(e.target.value)} placeholder="Left fairway bunker carry" />
              </div>
            </div>
          )}

          <ul className="divide-y divide-neutral-100 text-sm" data-testid="points">
            {hole.tees.map((t, i) => (
              <Row key={`t${i}`} colour={TEE_COLOUR} text={`${t.name} tee`} onRemove={() => update({ ...hole, tees: hole.tees.filter((_, j) => j !== i) })} />
            ))}
            {(["front", "middle", "back"] as const).map((k) =>
              hole.green[k] ? (
                <Row key={k} colour={GREEN_COLOUR} text={`Green ${k}`} onRemove={() => update({ ...hole, green: { ...hole.green, [k]: null } })} />
              ) : null,
            )}
            {hole.hazards.map((z, i) => (
              <Row
                key={`h${i}`}
                colour={HAZARD_COLOURS[z.type]}
                text={`${z.label} (${HAZARD_TYPES[z.type].toLowerCase()})`}
                onRemove={() => update({ ...hole, hazards: hole.hazards.filter((_, j) => j !== i) })}
              />
            ))}
            {!holeBounds(hole) && <li className="py-2 text-neutral-500">Nothing placed on this hole yet.</li>}
          </ul>
          <Message state={msg} />
          <div className="flex gap-2">
            <button type="button" className="btn flex-1" disabled={saving} onClick={() => save(hole)}>
              {saving ? "Saving…" : `Save hole ${sel}`}
            </button>
            {sel < 18 && (
              <button type="button" className="btn-quiet" onClick={() => setSel(sel + 1)}>
                Next hole ›
              </button>
            )}
          </div>
          {dirty.size > 0 && (
            <p className="text-xs text-amber-700">
              Not saved yet: hole {[...dirty].sort((a, b) => a - b).join(", ")}.
              {dirty.size > 1 && (
                <button
                  type="button"
                  className="ml-1 underline"
                  disabled={saving}
                  onClick={() => saveAll([...dirty].sort((a, b) => a - b).map((n) => holes[n]))}
                >
                  Save all
                </button>
              )}
            </p>
          )}
        </div>

        <div className="card space-y-2 p-4 text-sm">
          <h2 className="font-semibold">Find the course</h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setGoTo(String(new FormData(e.currentTarget).get("at") ?? "") + `#${Date.now()}`);
            }}
          >
            <input name="at" className="input py-1.5" placeholder="12.9286, 74.8955" aria-label="Latitude, longitude" />
            <button className="btn-quiet">Go</button>
          </form>
          <p className="text-xs text-neutral-500">Paste latitude, longitude (e.g. from Google Maps: right-click the course).</p>
        </div>

        <div className="card space-y-2 p-4 text-sm">
          <h2 className="font-semibold">Course file</h2>
          <p className="text-neutral-600">Download the whole map as a file to keep a copy, or load one made earlier.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-quiet" onClick={exportJson}>Download course file</button>
            <label className="btn-quiet cursor-pointer">
              Load course file
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                data-testid="import"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importFile(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ colour, text, onRemove }: { colour: string; text: string; onRemove: () => void }) {
  return (
    <li className="flex items-center justify-between gap-2 py-1.5">
      <span className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rounded-full border border-neutral-400" style={{ background: colour }} />
        {text}
      </span>
      <button type="button" className="text-xs text-neutral-500 underline" onClick={onRemove}>
        Remove
      </button>
    </li>
  );
}

function EditorMap({
  holes,
  sel,
  onPlace,
  onMove,
  goTo,
}: {
  holes: Record<number, HoleMap>;
  sel: number;
  onPlace: (p: LatLng) => void;
  onMove: (h: HoleMap) => void;
  goTo: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const first = Object.values(holes).map(holeBounds).find(Boolean);
  const ready = useLeafletMap(el, first ? first[0] : { lat: 20.6, lng: 78.9 }, first ? 16 : 5);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const cb = useRef({ onPlace, onMove });
  cb.current = { onPlace, onMove };
  const hole = holes[sel];

  useEffect(() => {
    if (!ready) return;
    const { map } = ready;
    map.on("click", (e: Leaflet.LeafletMouseEvent) => cb.current.onPlace({ lat: e.latlng.lat, lng: e.latlng.lng }));
    layer.current = ready.L.layerGroup().addTo(map);
    return () => {
      map.off("click");
    };
  }, [ready]);

  // Fit the map to a hole when it is chosen (if it has anything on it).
  useEffect(() => {
    if (!ready) return;
    const b = holeBounds(holes[sel]);
    const prevGreen = sel > 1 ? greenMiddle(holes[sel - 1]) : null;
    if (b) ready.map.fitBounds([ll(b[0]), ll(b[1])], { padding: [60, 60], maxZoom: 18 });
    else if (prevGreen) ready.map.setView(ll(prevGreen), 17);
    // Only when the hole changes, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sel]);

  useEffect(() => {
    if (!ready || !goTo) return;
    const m = goTo.split("#")[0].match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/);
    if (m) ready.map.setView([Number(m[1]), Number(m[2])], 16);
  }, [ready, goTo]);

  useEffect(() => {
    if (!ready || !layer.current) return;
    const { L } = ready;
    const g = layer.current;
    g.clearLayers();
    // Other holes, faintly, for context.
    for (const h of Object.values(holes)) {
      if (h.hole === sel) continue;
      const m = greenMiddle(h);
      if (h.tees[0] && m) L.polyline([ll(h.tees[0]), ll(m)], { color: "#fff", weight: 1, opacity: 0.4 }).addTo(g);
      if (m) L.marker(ll(m), { icon: dot(L, "rgba(255,255,255,.7)", String(h.hole), 18, "#111"), interactive: false }).addTo(g);
    }
    const drag = (p: Leaflet.Marker, apply: (h: HoleMap, q: LatLng) => void) =>
      p.on("dragend", () => {
        const q = p.getLatLng();
        const h = structuredClone(hole);
        apply(h, { lat: Math.round(q.lat * 1e7) / 1e7, lng: Math.round(q.lng * 1e7) / 1e7 });
        cb.current.onMove(h);
      });
    const mid = greenMiddle(hole);
    if (hole.tees[0] && mid) L.polyline([ll(hole.tees[0]), ll(mid)], { color: "#fff", weight: 2, dashArray: "4 6" }).addTo(g);
    hole.tees.forEach((t, i) =>
      drag(
        L.marker(ll(t), { icon: dot(L, TEE_COLOUR, "T", 22, "#111"), draggable: true }).bindTooltip(esc(`${t.name} tee`)).addTo(g),
        (h, q) => (h.tees[i] = { ...h.tees[i], ...q }),
      ),
    );
    (["front", "middle", "back"] as const).forEach((k) => {
      const p = hole.green[k];
      if (p)
        drag(
          L.marker(ll(p), { icon: dot(L, GREEN_COLOUR, k[0].toUpperCase(), 20), draggable: true }).bindTooltip(`Green ${k}`).addTo(g),
          (h, q) => (h.green[k] = q),
        );
    });
    hole.hazards.forEach((z, i) =>
      drag(
        L.marker(ll(z), { icon: dot(L, HAZARD_COLOURS[z.type], "", 16), draggable: true }).bindTooltip(esc(z.label)).addTo(g),
        (h, q) => (h.hazards[i] = { ...h.hazards[i], ...q }),
      ),
    );
  }, [ready, holes, sel, hole]);

  return <div ref={el} className="relative z-0 h-[70vh] min-h-96 w-full rounded-xl bg-neutral-800" data-testid="editor-map" />;
}
