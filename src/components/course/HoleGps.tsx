"use client";

import Link from "@/components/ui/Link";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import {
  bearing,
  offset,
  formatDistance,
  greenMiddle,
  haversine,
  holeBounds,
  holeDistances,
  HAZARD_TYPES,
  clubShort,
  gpsBars,
  reachClubs,
  arcCentre,
  ON_TEE_METRES,
  distanceToHole,
  inReach,
  playsLikeWithClub,
  feltWind,
  mph,
  strongGustMph,
  type BagClub,
  type HeightGrid,
  type HoleMap,
  type LatLng,
  type Unit,
  type Wind,
  WEAK_GPS_METRES,
  windWord,
  heightAt,
  flagPoint,
  FLAG_NAMES,
  type Flag,
} from "@/lib/course";
import { rainSoon, type ForecastPoint } from "@/lib/weather";
import PaceChip, { type RoundPace } from "./PaceChip";
import PauseExit, { PausedScreen } from "@/components/play/PauseExit";
import { usePause } from "@/lib/pause";
import { setDistanceUnit, setShareLocation, type postPosition } from "@/lib/course-actions";
import type { LiveCard } from "@/lib/play-data";
import { holeInPlay, holesFor } from "@/lib/play";
import { looksOn, ON_LINE_METRES } from "@/lib/hole-tracker";
import { useHoleTrack } from "@/lib/use-hole-track";
import ScoreBar, { CARD_STATE_EVENT, OPEN_CARD_EVENT } from "../play/ScoreBar";
import { APPROACH_KEY, DEFAULT_APPROACH, extraKey, makePlan, MAX_EXTRA, MAX_POINTS, planKey, readNumber, readSaved, snapToLine, writeNumber, writeSaved, type Plan } from "@/lib/plan";
import { MeasureButton, MeasurePanel, useMeasure } from "./ShotMarker";
import { dot, esc, GREEN_COLOUR, HAZARD_COLOURS, ll, pointUp, TEE_COLOUR, useLeafletMap, type L } from "./leaflet";

type Fix = LatLng & { accuracy: number };

const POST_EVERY_MS = 30_000;
export default function HoleGps({
  slug,
  memberId,
  hole: mapHole,
  holes,
  teeName: cardTee,
  yardsAll: cardYards = null,
  prefs,
  today,
  card,
  scorePar: cardPar,
  scoreSi: cardSi,
  teeSets = [],
  startTees = [],
  follow = false,
  homeHref,
  lean = false,
  bag,
  noClubs = false,
  reachDefault = false,
  handicap = null,
  heights,
  hcps,
  hcpNote,
  wind: forecastWind = null,
  sheltered = [],
  temp = null,
  rain = [],
  pace = null,
  flag = null,
}: {
  slug: string;
  memberId: string;
  hole: HoleMap;
  /** The tees the player is playing (first tee otherwise): used for distances away from the course. */
  teeName?: string | null;
  holes: HoleMap[];
  /** Scorecard yards per hole on the player's tees (the map's straight line otherwise). */
  yardsAll?: (number | null)[] | null;
  prefs: { unit: Unit; share: boolean };
  today: string;
  card: LiveCard | null;
  scorePar: number[] | null;
  scoreSi: number[] | null;
  /** The club's tees, for a player with no card to pick theirs (a card fixes the tees). */
  teeSets?: TeeChoice[];
  /** The club's usual starting holes: the order of play for someone with no card runs from the one they start on. */
  startTees?: string[];
  /** Opened from Play: go straight to the hole the phone last had the player on. */
  follow?: boolean;
  /** Where the home button goes (Play, for someone who only sees Play). */
  homeHref?: string;
  /** This person only sees Play. */
  lean?: boolean;
  bag: BagClub[];
  /** No club advice (a guest with no My bag): distances only, no club names or reach arcs. */
  noClubs?: boolean;
  /** Club reach arcs on unless the player turned them off on this phone (on for everyone since 21 Dec 2026). */
  reachDefault?: boolean;
  /** The player's handicap index: wider club reach arcs for higher handicaps. */
  handicap?: number | null;
  heights: HeightGrid | null;
  /** Course handicap by member id, for net scores and points on the card. */
  hcps: Record<string, number>;
  hcpNote?: string | null;
  /** Forecast wind for the course (null when the weather can't be had: plays-like then uses slope only). */
  wind?: Wind | null;
  /** Holes the club marks as sheltered by trees: less wind felt there. */
  sheltered?: number[];
  temp?: number | null;
  /** Hourly forecast steps (cached), for a rain warning. */
  rain?: ForecastPoint[];
  pace?: RoundPace | null;
  /** Today's flag position set by the desk (null = not set: distances to the middle as usual). */
  flag?: Flag | null;
}) {
  const [unit, setUnit] = useState<Unit>(prefs.unit);
  // Pause (this phone only): GPS and the round clock stop until Resume.
  const myCard = card?.status === "playing" && card.players.some((p) => p.memberId === memberId && p.toHole == null) ? card.id : null;
  const { paused } = usePause(myCard);
  const [share, setShare] = useState(prefs.share);
  const [fix, setFix] = useState<Fix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [onHole, setOnHole] = useState<number | null>(null);
  // The group ahead (an unnamed position), sent back while this player shares their own location.
  const [ahead, setAhead] = useState<(LatLng & { hole: number; metres: number }) | null>(null);
  // Moving between holes happens on the phone: every hole's map and the card are already here, so going back
  // or forward a hole needs nothing from the server (each trip used to rebuild the whole screen there, and on a
  // weak signal or a busy server that broke off half way and crashed the screen). The address follows along.
  const [holeNo, setHoleNo] = useState(mapHole.hole);
  const shown = holes.find((h) => h.hole === holeNo) ?? mapHole;
  const holeRef = useRef(holeNo);
  holeRef.current = holeNo;
  const show = (h: number) => {
    if (!holes.some((x) => x.hole === h)) return false;
    setHoleNo(h);
    try {
      window.history.replaceState(window.history.state, "", `/${slug}/course/${h}`);
    } catch {}
    return true;
  };
  // With no card the player picks their tees here (kept on this phone); a card fixes them for the group.
  const [teePick, setTeePick] = useState<string | null>(null);
  useEffect(() => {
    try {
      setTeePick(localStorage.getItem(`teeslot:tee:${slug}`));
    } catch {}
  }, [slug]);
  const pickTee = (name: string) => {
    setTeePick(name);
    try {
      localStorage.setItem(`teeslot:tee:${slug}`, name);
    } catch {}
  };
  const ownTee = !card && teeSets.length ? (teeSets.find((t) => t.name === teePick) ?? teeSets.find((t) => t.name === cardTee) ?? teeSets[0]) : null;
  const teeName = ownTee?.name ?? cardTee;
  const yardsAll = ownTee?.yards ?? cardYards;
  const scorePar = ownTee?.par ?? cardPar;
  const scoreSi = ownTee?.si ?? cardSi;
  // Only the wind felt on this hole is shown or used: about half the forecast, less on a sheltered hole.
  const isSheltered = sheltered.includes(holeNo);
  const wind = useMemo(() => feltWind(forecastWind, isSheltered), [forecastWind, isSheltered]);
  const par = scorePar?.[holeNo - 1] ?? null;
  const yards = yardsAll?.[holeNo - 1] ?? null;
  // The player's own tee first, so "from the tee" and the hole length are from their tee.
  const hole = useMemo(() => {
    const i = teeName ? shown.tees.findIndex((t) => t.name.toLowerCase() === teeName.toLowerCase()) : -1;
    return i > 0 ? { ...shown, tees: [shown.tees[i], ...shown.tees.filter((_, j) => j !== i)] } : shown;
  }, [shown, teeName]);

  // ---- live position from the phone (not while the round is paused) ----
  useEffect(() => {
    if (paused) return setFix(null);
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
  }, [paused]);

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
      fetch("/api/play/position", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ club: slug, lat: f.lat, lng: f.lng, accuracy: f.accuracy }),
      })
        .then((res) => res.json() as Promise<Awaited<ReturnType<typeof postPosition>>>)
        .then((r) => {
          if (stop || !("hole" in r)) return;
          setOnHole(r.hole);
          setAhead(r.ahead ?? null);
        })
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
  // The group's card as it changes (the score bar sends it whenever a score goes in), for which hole is being played.
  const [liveCard, setLiveCard] = useState<LiveCard | null>(card);
  useEffect(() => {
    const on = (e: Event) => setLiveCard((e as CustomEvent<LiveCard | null>).detail ?? null);
    window.addEventListener(CARD_STATE_EVENT, on);
    return () => window.removeEventListener(CARD_STATE_EVENT, on);
  }, []);
  // The hole being played is followed by GPS from hole to hole (lib/hole-tracker): the tee the player stands on, the
  // fairway they walk down, the order of play. No score is needed for it, and no card either. A card only gives the
  // order of the holes, and where a new round starts.
  const playingCard = liveCard?.status === "playing" ? liveCard : null;
  const trackCard = useMemo(() => {
    if (!playingCard) return null;
    const me = playingCard.players.find((p) => p.memberId === memberId);
    const order = me ? holesFor(playingCard.order, me.fromHole, me.toHole) : playingCard.order;
    return order.length ? { id: playingCard.id, order, start: holeInPlay(playingCard, memberId) ?? order[0] } : null;
  }, [playingCard, memberId]);
  // The screen follows the player onto each hole. Turning to another hole to look at it stops that until they go
  // back, say they are on it, or move on to a new hole.
  const [following, setFollowing] = useState(true);
  const [announce, setAnnounce] = useState<number | null>(null);
  useEffect(() => {
    if (announce == null) return;
    const t = setTimeout(() => setAnnounce(null), 2800);
    return () => clearTimeout(t);
  }, [announce]);
  const track = useHoleTrack({
    slug,
    memberId,
    today,
    holes,
    card: trackCard,
    startTees,
    fix: paused ? null : fix,
    onAuto: (h, why) => {
      if (why === "load" && !follow && h !== holeRef.current) return setFollowing(false);
      setFollowing(true);
      if (h !== holeRef.current && show(h) && why === "move") setAnnounce(h);
    },
  });
  const playing = track.tracked;
  /** The player turns to a hole: theirs if they are standing on it, otherwise just a look. */
  const goTo = (h: number) => {
    if (!show(h)) return;
    if (h === playing) return setFollowing(true);
    if (track.fix && looksOn(holes, h, playing, track.fix)) {
      track.choose(h);
      setFollowing(true);
    } else setFollowing(playing == null);
  };
  /** "I'm on this hole": the player's word beats the phone's guess. */
  const imHere = () => {
    track.choose(holeNo);
    setFollowing(true);
  };
  // Only the hole being played measures from where the player stands, once they have reached it; every other hole
  // from its tee (so looking ahead, or planning at the clubhouse, shows each hole as from its tee).
  const dist = useMemo(() => holeDistances(hole, good, holes, playing === hole.hole), [hole, good, holes, playing]);
  // Looking at another hole while standing near it (a shared fairway, or the phone guessed wrong): one tap fixes it.
  const couldBeHere = playing !== hole.hole && !!track.fix && distanceToHole(hole, track.fix) <= ON_LINE_METRES;
  const middle = greenMiddle(hole);
  // Today's flag, when the desk set one and this green has the dots to place it: the big number, plays-like and the
  // club are then to the flag. Otherwise everything is to the middle, as always.
  // Near the green the player can drag the flag to where the pin really is today (kept on this phone for the day).
  const pinKey = `teeslot:pin:${slug}:${hole.hole}:${today}`;
  const [myPin, setMyPin] = useState<LatLng | null>(null);
  useEffect(() => setMyPin(readSaved(pinKey)?.[0] ?? null), [pinKey]);
  const movePin = (p: LatLng | null) => {
    writeSaved(pinKey, p ? [p] : null);
    setMyPin(p);
  };
  const deskPin = useMemo(() => flagPoint(hole, flag), [hole, flag]);
  const pin = myPin ?? deskPin;
  const pinWord = myPin ? "Pin" : flag && deskPin ? `${FLAG_NAMES[flag].colour} flag` : null;
  const pinHex = !myPin && flag && deskPin ? FLAG_NAMES[flag].hex : null;
  const toPin = pin && dist.origin ? haversine(dist.origin, pin) : null;
  const nearGreen = !dist.fromTee && dist.middle != null && dist.middle <= 150 * 0.9144;
  const flagAt = pin ?? middle;
  const pinMovable = nearGreen || !!myPin;
  // Kept the same object until something changes, so a GPS update never redraws the flag in the middle of a drag.
  const pinMark = useMemo(
    () => (flagAt ? { at: flagAt, hex: pinHex, movable: pinMovable } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flagAt?.lat, flagAt?.lng, pinHex, pinMovable],
  );
  const target = pin ?? middle;
  const big = toPin ?? dist.middle;
  // The scorecard length when the club has it: the straight line on the map is shorter on doglegs.
  const length = yards ? yards * 0.9144 : hole.tees[0] && middle ? haversine(hole.tees[0], middle) : null;
  const hazards = [...dist.hazards].sort((a, b) => a.distance - b.distance);
  // Uphill plays longer, downhill shorter; the club is picked for the distance it plays.
  // The wind counts more for a high wedge than a low driver, so the club for the shot is picked first.
  const { plays, club: playClub } = playsLikeWithClub(big, dist.origin, target, heights, wind, bag);
  // A club only when the green can be reached in one shot: "Driver" for 429 yards would mislead.
  const club = !noClubs && big != null && inReach(plays?.metres ?? big, bag) ? playClub : null;
  // Playing points for a par 4 or 5: the player's own (dragged on the map, kept on this phone) or worked out from the bag.
  // Anything going wrong here only hides the plan; the rest of the screen is unchanged.
  const teeKey = planKey(slug, hole.hole, hole.tees[0]?.name ?? "tee");
  const [saved, setSaved] = useState<LatLng[] | null>(null);
  useEffect(() => setSaved(readSaved(teeKey)), [teeKey]);
  // Extra shots for a shorter hitter (+ Shot), kept on this phone for this hole and tee until taken away (− Shot).
  const xKey = extraKey(slug, hole.hole, hole.tees[0]?.name ?? "tee");
  const [extra, setExtra] = useState(0);
  useEffect(() => setExtra(readNumber(xKey, 0, 0, MAX_EXTRA)), [xKey]);
  // What a lay-up leaves to the green (one setting for all holes, under More).
  const [approach, setApproach] = useState(DEFAULT_APPROACH);
  useEffect(() => setApproach(readNumber(APPROACH_KEY, DEFAULT_APPROACH, 20, 220)), []);
  const plan = useMemo<Plan | null>(() => {
    try {
      const p = makePlan({ hole, par, origin: dist.origin, fromTee: dist.fromTee, bag, heights, saved, wind, extra, approach });
      return p && noClubs ? { ...p, shots: p.shots.map((x) => ({ ...x, club: null })) } : p;
    } catch {
      return null;
    }
  }, [hole, par, dist.origin, dist.fromTee, bag, heights, saved, wind, extra, approach, noClubs]);
  const saveExtra = (n: number) => {
    writeNumber(xKey, n > 0 ? n : null);
    setExtra(n);
  };
  // + Shot: one more point, the plan worked out again (points the player moved on this hole go back to the app's).
  const addShot = () => {
    if (extra >= MAX_EXTRA) return;
    writeSaved(teeKey, null);
    setSaved(null);
    saveExtra(extra + 1);
  };
  // − Shot: takes the extra point away (and any points the player added or moved on this hole).
  const removeShot = () => {
    writeSaved(teeKey, null);
    setSaved(null);
    if (extra > 0) saveExtra(extra - 1);
  };
  const canRemove = extra > 0 || !!plan?.custom;
  // Long-press on the white line: a point there.
  const addPointAt = (p: LatLng) => {
    const mid = greenMiddle(hole);
    if (!dist.origin || !mid) return;
    const pts = plan?.points ?? [];
    const q = snapToLine([dist.origin, ...pts, mid], p);
    if (!q || pts.length >= MAX_POINTS) return;
    const next = [...pts, q].sort((a, b) => haversine(b, mid) - haversine(a, mid));
    writeSaved(teeKey, next);
    setSaved(next);
  };
  const changeApproach = (by: number) => {
    const step = unit === "yd" ? 10 * 0.9144 : 10;
    const v = Math.max(20, Math.min(220, Math.round((approach + by * step) / step) * step));
    writeNumber(APPROACH_KEY, v);
    setApproach(v);
  };
  // The club for the next shot: to the first playing point when there is a plan, otherwise to the green when in reach.
  const nextClub = plan?.shots[0]?.club ?? club;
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
  // Measure shot: started only on the course with live GPS; once started it follows the player wherever the ball went.
  const live = !dist.fromTee && good != null;
  const measure = useMeasure(slug, memberId, today, good);
  const startMeasure = () => measure.start(hole.hole, nextClub);
  const n = hole.hole;
  const prev = n > 1 ? n - 1 : 18;
  const next = n < 18 ? n + 1 : 1;
  const mapped = new Set(holes.map((h) => h.hole));
  const [more, setMore] = useState(false);
  const [picker, setPicker] = useState(false);
  // The Scorecard box under the strip: shown while the group has a card (the score bar says when it does).
  const hasCard = !!liveCard;
  const [tip, setTip] = useState<"gps" | "wind" | "layers" | null>(null);
  // Map layers the player can turn on and off (kept on this phone): rings round the green, club reach arcs.
  const [layers, setLayers] = useState<Layers>({ rings: true, reach: false });
  useEffect(() => setLayers(readLayers(reachDefault)), [reachDefault]);
  const toggleLayer = (k: keyof Layers) => {
    const next = { ...layers, [k]: !layers[k] };
    setLayers(next);
    try {
      localStorage.setItem(LAYERS_KEY, JSON.stringify(next));
    } catch {}
  };
  // Keep the screen awake: only when the player turns it on under More (for a phone on a buggy or trolley holder;
  // in a pocket an awake screen takes stray touches). Where the phone can't, nothing happens.
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    try {
      setAwake(localStorage.getItem(AWAKE_KEY) === "1");
    } catch {}
  }, []);
  const toggleAwake = (on: boolean) => {
    setAwake(on);
    try {
      localStorage.setItem(AWAKE_KEY, on ? "1" : "0");
    } catch {}
  };
  useEffect(() => {
    if (!awake) return;
    type Lock = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Lock> } };
    if (!nav.wakeLock) return;
    let lock: Lock | null = null;
    let gone = false;
    const get = () => {
      if (gone || document.visibilityState !== "visible") return;
      nav.wakeLock!.request("screen")
        .then((l) => {
          if (gone) l.release().catch(() => {});
          else lock = l;
        })
        .catch(() => {});
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", get);
      lock?.release().catch(() => {});
    };
  }, [awake]);
  // Rain in the next hour or so, from the cached forecast. Worked out after the page loads so the time is the phone's.
  const [rainAt, setRainAt] = useState<string | null>(null);
  useEffect(() => {
    try {
      const r = rainSoon(rain, Date.now());
      setRainAt(r ? new Date(r.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);
    } catch {
      setRainAt(null);
    }
  }, [rain]);
  // The map fills the phone: nothing behind it should scroll while it is open.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, []);
  useEffect(() => {
    setMore(false);
    setTip(null);
    setPicker(false);
  }, [n]);

  const status = dist.fromTee
    ? fix && !good
      ? `GPS signal is weak (±${Math.round(fix.accuracy)} m), so distances are from the ${hole.tees[0]?.name ?? ""} tee for now.`
      : fix
        ? playing === n
          ? `Distances are from the ${hole.tees[0]?.name ?? ""} tee until you reach it.`
          : `You're not on this hole, so distances are from the ${hole.tees[0]?.name ?? ""} tee.`
        : (gpsError ?? "Finding your location… distances are from the tee for now.")
    : `Live GPS ±${Math.round(good!.accuracy)} m`;
  // One short line for the bottom bar when no score is being kept.
  const statusShort = dist.fromTee
    ? fix && !good
      ? "Weak GPS: from the tee"
      : fix
        ? playing === n
          ? "From the tee until you reach it"
          : "From the tee: you're not on this hole"
        : gpsError?.startsWith("Location is blocked")
          ? "Location is off: from the tee"
          : "Finding you… from the tee"
    : "From where you stand";
  const bars = gpsBars(fix?.accuracy);
  const gpsShort = gpsError?.startsWith("Location is blocked") && !fix ? "Off" : fix ? (fix.accuracy > 20 ? "Weak" : `±${Math.round(fix.accuracy)}m`) : "…";
  const si = scoreSi?.[n - 1] ?? null;
  const showShots = live;
  // On the tee (within 30 yards of one of this hole's tees, or measuring from the tee): driver and the next four.
  const onTee = !!dist.origin && (dist.fromTee || hole.tees.some((t) => haversine(t, dist.origin!) <= ON_TEE_METRES));
  const reachList = useMemo(
    () => (layers.reach && !noClubs && dist.origin ? reachClubs(bag, dist.back ?? dist.middle, onTee, handicap) : null),
    [layers.reach, noClubs, dist.origin, dist.back, dist.middle, onTee, bag, handicap],
  );
  // Ground height from where the player is (or the tee) to the middle of the green, for the strip on the right.
  const slope = useMemo(() => {
    const a = heightAt(heights, dist.origin), b = heightAt(heights, middle);
    if (a == null || b == null) return null;
    const v = Math.round(unit === "yd" ? (b - a) / 0.9144 : b - a);
    if (Math.abs(v) < 1) return { text: "Level", word: "Slope" };
    return { text: `${v > 0 ? "+" : "−"}${Math.abs(v)}${unit === "yd" ? "yd" : "m"}`, word: v > 0 ? "Uphill" : "Downhill" };
  }, [heights, dist.origin, middle, unit]);
  const humidity = wind?.humidity != null && Number.isFinite(wind.humidity) ? Math.round(wind.humidity) : null;
  const hasBar = !!(scorePar && scoreSi);
  // Floating boxes sit above the score bar (and the shot bar when it shows).
  // A round being scored has the taller two-row score bar (players, then Add score).
  const tall = hasBar && !!playingCard;
  // No score being kept: one slim bar with Measure shot (or why the distances are from the tee) and Keep score.
  const idle = hasBar && (!liveCard || liveCard.status === "abandoned");
  // The group's pace counts the holes played: those scored, or those the player has walked past.
  const paceNow = pace && trackCard && playing != null ? { ...pace, holesDone: Math.max(pace.holesDone, trackCard.order.indexOf(playing)) } : pace;
  // While scoring, Mark ball sits in the score bar's bottom row, so it adds no height.
  const shotBar = showShots && !tall && !idle;
  const above = shotBar
    ? "bottom-[calc(env(safe-area-inset-bottom)+11rem)]"
    : hasBar
      ? tall
        ? "bottom-[calc(env(safe-area-inset-bottom)+9.75rem)]"
        : "bottom-[calc(env(safe-area-inset-bottom)+6.75rem)]"
      : "bottom-[calc(env(safe-area-inset-bottom)+1rem)]";

  return (
    <div className={`fixed inset-0 z-[45] overflow-hidden bg-neutral-900 [--bar-lift:1.25rem] ${shotBar ? "hole-shots" : ""} ${tall ? "hole-tall" : ""}`} data-testid="hole-screen" data-playing={playing ?? ""} data-live={live ? "1" : ""}>
      {paused && myCard && <PausedScreen slug={slug} groupId={myCard} hole={n} />}
      <HoleMapView
        hole={hole}
        origin={dist.origin}
        player={dist.fromTee ? null : good}
        measureFrom={measure.from}
        plan={plan}
        onMovePoint={movePoint}
        onAddPoint={addPointAt}
        unit={unit}
        greenClub={club}
        rings={layers.rings}
        ahead={share && ahead && (ahead.hole === n || ahead.hole === next) ? ahead : null}
        reach={reachList}
        pin={pinMark}
        onMovePin={movePin}
      />

      {/* Top: leave, hole with previous/next, more. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]" data-testid="hole-top">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <Link href={homeHref ?? `/${slug}`} prefetch={false} aria-label="Home" className="float-btn pointer-events-auto" data-testid="hole-exit">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 11.5 12 4l8 7.5" />
              <path d="M6.5 10v9.5h11V10" />
              <path d="M10 19.5v-5h4v5" />
            </svg>
          </Link>
          <div className="pointer-events-auto flex h-14 min-w-0 flex-1 items-center rounded-[var(--radius-card)] bg-white/95 shadow-[var(--shadow-raised)] backdrop-blur-xl">
            <BarArrow onClick={() => goTo(prev)} label="Previous hole" show={mapped.has(prev)} dir="prev" />
            <button type="button" className="min-w-0 flex-1 rounded-xl py-1 text-center active:bg-sunken" onClick={() => setPicker(true)} aria-label={`Hole ${n}. Choose another hole`} data-testid="hole-title">
              <h1 className="flex items-center justify-center gap-1.5 text-[1.375rem] leading-tight font-bold tracking-tight">
                {playing === n && <span className="size-2.5 rounded-full bg-blue-600 ring-2 ring-blue-200" aria-hidden data-testid="here-dot" />}
                Hole {n}
                <svg viewBox="0 0 24 24" className="size-4 text-muted" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </h1>
              <p className="num truncate text-[13px] font-medium text-muted" data-testid="hole-info">
                {[par ? `Par ${par}` : null, length ? formatDistance(length, unit) : null, si ? `SI ${si}` : null].filter(Boolean).join(" · ")}
              </p>
            </button>
            <BarArrow onClick={() => goTo(next)} label="Next hole" show={mapped.has(next)} dir="next" />
          </div>
        </div>
        {/* Looking at another hole than the one being played: one tap back, or one tap to say "I'm on this one". */}
        {(couldBeHere || (!following && playing != null && playing !== n)) && (
          <div className="mt-2 flex flex-wrap justify-center gap-2" data-testid="hole-pills">
            {playing != null && playing !== n && (
              <button type="button" className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-neutral-900/90 px-4 text-[15px] font-semibold text-white shadow-lg" onClick={() => goTo(playing)} data-testid="back-to-mine">
                <span className="size-2.5 rounded-full bg-blue-400" aria-hidden />
                Back to hole {playing}
              </button>
            )}
            {couldBeHere && (
              <button type="button" className="pointer-events-auto inline-flex min-h-11 items-center rounded-full bg-white px-4 text-[15px] font-semibold text-brand shadow-lg" onClick={imHere} data-testid="im-here">
                I&apos;m on this hole
              </button>
            )}
          </div>
        )}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {paceNow && <PaceChip pace={paceNow} />}
          {rainAt && (
            <span className="pointer-events-auto rounded-full bg-sky-50/95 px-3 py-1 text-xs font-medium text-sky-900 shadow-sm" data-testid="rain">
              Rain likely around {rainAt}
            </span>
          )}
          {hole.source === "estimate" && (
            <span className="pointer-events-auto rounded-full bg-amber-50/95 px-3 py-1 text-xs font-medium text-amber-900 shadow-sm" data-testid="estimate">
              Rough map: can be out by 20 to 30 yards
            </span>
          )}
        </div>
      </div>

      {/* Left: distances to the green, and what the middle plays like. */}
      <div className={`pointer-events-none absolute left-3 z-20 w-[7.25rem] ${above}`}>
        {wind && hole.tees[0] && middle && (
          <div className="relative mb-2">
            <WindBox wind={wind} from={dist.origin ?? hole.tees[0]} to={middle} onClick={() => setTip(tip === "wind" ? null : "wind")} open={tip === "wind"} />
            {tip === "wind" && (
              <p
                className="pointer-events-auto absolute top-0 left-full z-30 ml-2 w-56 rounded-[var(--radius-control)] bg-neutral-900/90 p-3 text-sm leading-snug text-white shadow-lg"
                data-testid="wind-info"
                onClick={() => setTip(null)}
              >
                {windText(wind, temp, dist.origin ?? hole.tees[0], middle)}
              </p>
            )}
          </div>
        )}
        <div className="pointer-events-auto rounded-[var(--radius-card)] bg-white/95 px-2.5 pt-2 pb-2.5 text-center shadow-[var(--shadow-raised)] backdrop-blur-xl" data-testid="green-distances">
          {/* The one thing a player must be able to trust at a glance: is this from me, or from the tee? */}
          <p className={`mb-1 flex items-center justify-center gap-1.5 rounded-full py-0.5 text-[11px] font-bold tracking-wide uppercase ${live ? "bg-blue-50 text-blue-700" : "bg-sunken text-muted"}`} data-testid="dist-from">
            {live && <span className="size-2 rounded-full bg-blue-600" aria-hidden />}
            {live ? "From you" : "From tee"}
          </p>
          <EdgeRow label="Back" m={dist.back} unit={unit} />
          <div className="my-0.5">
            <span className="sr-only">{toPin != null && pinWord ? pinWord : "Middle"}</span>
            <span className="num block text-[2.75rem] leading-none font-extrabold tracking-tight text-ink" data-testid="dist-middle">
              {formatDistance(big, unit).split(" ")[0]}
            </span>
            {toPin != null && pinWord ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold whitespace-nowrap text-ink uppercase" data-testid="flag-label">
                {pinHex && <span className="size-2.5 rounded-full ring-1 ring-neutral-400" style={{ background: pinHex }} aria-hidden />}
                {pinWord}
              </span>
            ) : (
              <span className="text-[10px] font-semibold tracking-wider text-brand uppercase">Middle · {unit}</span>
            )}
          </div>
          <EdgeRow label="Front" m={dist.front} unit={unit} />
          {/* Always shown (Nasir's ask): on a still, level, standard day it is simply the middle distance. */}
          {dist.middle != null && (
            <div className="mt-2 border-t border-line pt-1.5" data-testid="plays-like">
              <span className="block text-[10px] font-semibold tracking-wider text-brand uppercase">Plays like</span>
              <span className="num text-[1.375rem] leading-tight font-bold text-brand">{formatDistance(plays?.metres ?? big, unit).split(" ")[0]}</span>
            </div>
          )}
          {nextClub && <NextClub club={nextClub} />}
        </div>
      </div>

      {/* Right: a slim strip of controls. */}
      <div className="pointer-events-none absolute top-[46%] right-3 z-20 -translate-y-1/2">
        <div className="pointer-events-auto flex w-[3.75rem] flex-col items-stretch divide-y divide-line/80 overflow-hidden rounded-full bg-white/95 py-1.5 shadow-[var(--shadow-raised)] backdrop-blur-xl" data-testid="rail">
          <button type="button" className="rail-item" onClick={() => setTip(tip === "gps" ? null : "gps")} aria-expanded={tip === "gps"} aria-label={`GPS ${bars} of 4. ${status}`} data-testid="gps-badge">
            <svg viewBox="0 0 24 24" className={`size-6 ${bars >= 3 ? "text-green-600" : bars === 2 ? "text-amber-500" : "text-red-500"}`} fill="currentColor" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <rect key={i} x={2 + i * 5.5} y={17 - i * 4.5} width="4" height={4 + i * 4.5} rx="1" opacity={i < bars ? 1 : 0.22} />
              ))}
            </svg>
            <span className="num">{gpsShort}</span>
          </button>
          {slope && (
            <div className="rail-item" data-testid="slope" aria-label={`${slope.word} ${slope.text}`}>
              <b className="num text-base leading-none text-ink">{slope.text}</b>
              <span>{slope.word}</span>
            </div>
          )}
          {humidity != null && (
            <div className="rail-item" data-testid="humidity" aria-label={`Humidity ${humidity}%`}>
              <b className="num text-base leading-none text-ink">{humidity}%</b>
              <span>Humidity</span>
            </div>
          )}
          {temp != null && (
            <div className="rail-item" data-testid="temp" aria-label={`Temperature ${temp}°C`}>
              <b className="num text-base leading-none text-ink">{temp}°</b>
              <span>Temp</span>
            </div>
          )}
          <button type="button" className="rail-item" onClick={() => setTip(tip === "layers" ? null : "layers")} aria-expanded={tip === "layers"} aria-label="Map rings and club reach" data-testid="layers">
            <svg viewBox="0 0 24 24" className={`size-6 ${layers.rings || layers.reach ? "text-brand" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <circle cx="12" cy="12" r="8.5" strokeDasharray="3 2.5" />
            </svg>
            <span>Rings</span>
          </button>
          {par != null && extra < MAX_EXTRA && (
            <button type="button" className="rail-item" onClick={addShot} aria-label="Add a shot to the plan" data-testid="add-shot">
              <b className="text-xl leading-none text-ink">+</b>
              <span>Shot</span>
            </button>
          )}
          {canRemove && (
            <button type="button" className="rail-item" onClick={removeShot} aria-label="Take the extra shot away" data-testid="remove-shot">
              <b className="text-xl leading-none text-ink">−</b>
              <span>Shot</span>
            </button>
          )}
          <button type="button" className="rail-item" aria-label="Plan, hazards and settings" onClick={() => setMore(true)} data-testid="hole-more">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M5 7h14M5 12h14M5 17h9" />
            </svg>
            <span>More</span>
          </button>
        </div>
        {hasBar && hasCard && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_CARD_EVENT))}
            className="pointer-events-auto mt-2.5 flex w-[3.75rem] flex-col items-center gap-0.5 rounded-[1.25rem] bg-brand py-2.5 text-white shadow-[var(--shadow-raised)] active:bg-brand-dark"
            aria-label="Open the scorecard"
            data-testid="strip-scorecard"
          >
            <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
              <path d="M3.5 9h17M3.5 14.5h17M9 4v16M14.5 4v16" />
            </svg>
            <span className="text-[10px] leading-tight font-bold">Score
              <br />
              card</span>
          </button>
        )}
        {tip && tip !== "wind" && (
          <p
            className="pointer-events-auto absolute top-1/2 right-full mr-2 w-56 -translate-y-1/2 rounded-[var(--radius-control)] bg-neutral-900/90 p-3 text-sm leading-snug text-white shadow-lg"
            data-testid={tip === "gps" ? "gps-status" : "layers-panel"}
            onClick={() => tip !== "layers" && setTip(null)}
          >
            {tip === "gps" ? (
              <>
                {fix ? `Signal ${["very weak", "weak", "fair", "good", "strong"][bars]} (±${Math.round(fix.accuracy)} m). ` : ""}
                {status}
              </>
            ) : (
              <span className="block space-y-1">
                <LayerSwitch on={layers.rings} onChange={() => toggleLayer("rings")} label={`${unit === "yd" ? "50, 100 and 150 yd" : "50, 100 and 150 m"} from the green`} />
                {!noClubs && (
                  <LayerSwitch on={layers.reach} onChange={() => toggleLayer("reach")} label="How far my clubs go from here (Dr, 3W, 5i, PW…)" />
                )}
              </span>
            )}
          </p>
        )}
      </div>
      {shotBar && (
        <div className="absolute inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+6rem)] z-20">
          <div className="mx-auto max-w-2xl rounded-[var(--radius-card)] bg-white p-2 shadow-[var(--shadow-raised)]">
            <MeasureButton m={measure} onStart={startMeasure} wide />
          </div>
        </div>
      )}

      {more && (
        <MoreSheet title={`Hole ${n}`} onClose={() => setMore(false)}>
          {myCard && (
            <div className="mb-4">
              <PauseExit slug={slug} groupId={myCard} onPause={() => setMore(false)} />
            </div>
          )}
          {plan && <PlanCard plan={plan} unit={unit} onReset={resetPlan} />}
          <div className="mt-3 flex items-center justify-between gap-3 text-sm" data-testid="approach">
            <span>
              Extra shots leave
              <span className="block text-xs text-muted">+ Shot adds one, − Shot takes it away; long-press the line to add one there</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <button type="button" className="btn-ghost btn-sm size-10 text-lg" onClick={() => changeApproach(-1)} aria-label="Shorter">−</button>
              <strong className="num w-16 text-center text-lg">{formatDistance(approach, unit)}</strong>
              <button type="button" className="btn-ghost btn-sm size-10 text-lg" onClick={() => changeApproach(1)} aria-label="Longer">+</button>
            </span>
          </div>
          {myPin && (
            <div className="mt-3 flex items-center justify-between text-sm" data-testid="pin-moved">
              <span>You moved the pin on this hole</span>
              <button type="button" className="btn-ghost btn-sm -mr-2" onClick={() => movePin(null)}>Reset</button>
            </div>
          )}
          {hazards.length > 0 && (
            <section className="mt-4" data-testid="hazards">
              <h2 className="eyebrow text-muted">Hazards</h2>
              <ul className="mt-1 divide-y divide-line/70">
                {hazards.map((z, i) => (
                  <li key={i} className="flex min-h-12 items-center justify-between gap-2 py-1.5">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="size-3 shrink-0 rounded-full ring-2 ring-white" style={{ background: HAZARD_COLOURS[z.type], boxShadow: "0 0 0 1px rgba(0,0,0,.15)" }} />
                      <span className="truncate">
                        {z.label}
                        <span className="sr-only"> ({HAZARD_TYPES[z.type]})</span>
                      </span>
                    </span>
                    <strong className="num shrink-0 text-lg">{formatDistance(z.distance, unit)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {plays && (
            <p className="mt-4 text-sm text-muted">
              To the {toPin != null ? "flag" : "middle"} it plays like <strong className="text-ink">{formatDistance(plays.metres, unit)}</strong>
              {playsParts(plays, unit) && <> ({playsParts(plays, unit)})</>}.
            </p>
          )}
          <p className="mt-2 flex items-start gap-1.5 text-sm text-muted">
            <span className={`mt-1.5 size-2 shrink-0 rounded-full ${dist.fromTee ? "bg-amber-400" : "bg-green-500"}`} aria-hidden />
            {status}
          </p>

          <section className="mt-5 space-y-4 border-t border-line pt-4 text-sm" data-testid="hole-settings">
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
                  Helps the desk keep play moving, and shows you the group ahead. Players behind see you only as an unnamed dot. Only
                  sent while this screen is open; kept for one day.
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
                  if (!on) {
                    setOnHole(null);
                    setAhead(null);
                  }
                  setShareLocation(slug, on).catch(() => {});
                }}
              />
            </label>
            <label className="flex items-start justify-between gap-3">
              <span>
                Keep screen awake
                <span className="block text-xs text-muted">For a phone on a buggy or trolley holder. Off, the phone locks as usual.</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="mt-1 h-5 w-5 accent-[var(--brand)]"
                checked={awake}
                onChange={(e) => toggleAwake(e.target.checked)}
                data-testid="awake"
              />
            </label>
            {share && (
              <p className="text-xs text-green-800" data-testid="sharing">
                Sharing your location{onHole ? ` · the club sees you on hole ${onHole}` : ""}.
              </p>
            )}
          </section>
          {!lean && (
            <p className="mt-4 text-center">
              <Link href={`/${slug}/course`} className="inline-flex min-h-11 items-center text-sm font-medium text-brand">
                All holes
              </Link>
            </p>
          )}
        </MoreSheet>
      )}

      {hasBar && (
        <ScoreBar
          slug={slug}
          memberId={memberId}
          hole={n}
          par={scorePar!}
          si={scoreSi!}
          initial={card}
          hcps={hcps}
          hcpNote={hcpNote}
          lean={lean}
          onHole={(h, scored) => {
            // A hole just scored: the player moves on to the next, wherever the phone thinks they are standing.
            if (scored == null) return goTo(h);
            track.scored(scored, h);
            show(h);
            setFollowing(true);
          }}
          stripCard
          extra={showShots && tall ? <MeasureButton m={measure} onStart={startMeasure} /> : null}
          idle={
            <>
              {live ? (
                <span className="min-w-0 flex-1">
                  <MeasureButton m={measure} onStart={startMeasure} wide />
                </span>
              ) : (
                <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-2 pl-2 text-left text-[15px] leading-tight font-medium text-ink-soft" onClick={() => setTip(tip === "gps" ? null : "gps")} data-testid="idle-status">
                  <span className={`size-2.5 shrink-0 rounded-full ${fix && good ? "bg-amber-400" : "bg-neutral-300"}`} aria-hidden />
                  <span className="min-w-0">{statusShort}</span>
                </button>
              )}
              <Link href={`/${slug}/play?score=1`} prefetch={false} className="btn-quiet min-h-12 shrink-0 rounded-xl px-4 text-[15px]" data-testid="keep-score">
                Keep score
              </Link>
            </>
          }
        />
      )}
      {announce != null && <Announce hole={announce} par={scorePar?.[announce - 1] ?? null} yards={yardsAll?.[announce - 1] ?? null} unit={unit} />}
      {picker && (
        <HolePicker
          holes={holes.map((h) => h.hole)}
          par={scorePar}
          shown={n}
          playing={playing}
          tees={card ? [] : teeSets.map((t) => t.name)}
          tee={teeName ?? null}
          onTee={pickTee}
          onPick={(h) => {
            setPicker(false);
            goTo(h);
          }}
          onClose={() => setPicker(false)}
        />
      )}
      <MeasurePanel m={measure} bag={bag} unit={unit} />
    </div>
  );
}

/** A club's tees as the hole map needs them: name, and yards, par and stroke index for each hole. */
export type TeeChoice = { name: string; yards: (number | null)[] | null; par: number[]; si: number[] };

/** "Hole 7", big, for a moment when the phone moves the player on to a new hole (large: read without glasses). */
function Announce({ hole, par, yards, unit }: { hole: number; par: number | null; yards: number | null; unit: Unit }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[26%] z-40 flex justify-center px-6" role="status" aria-live="polite" data-testid="hole-announce">
      <div className="hole-announce rounded-[1.75rem] bg-neutral-900/90 px-9 py-5 text-center text-white shadow-2xl backdrop-blur">
        <p className="text-sm font-semibold tracking-[0.2em] text-white/70 uppercase">Hole</p>
        <p className="num text-[5.5rem] leading-none font-extrabold tracking-tight">{hole}</p>
        {(par || yards) && (
          <p className="num mt-1 text-xl font-semibold text-white/90">
            {[par ? `Par ${par}` : null, yards ? formatDistance(yards * 0.9144, unit) : null].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
    </div>
  );
}

/** Every hole on one sheet, big enough to tap without glasses; the hole being played is marked. Tees too, with no card. */
function HolePicker({
  holes,
  par,
  shown,
  playing,
  tees,
  tee,
  onTee,
  onPick,
  onClose,
}: {
  holes: number[];
  par: number[] | null;
  shown: number;
  playing: number | null;
  tees: string[];
  tee: string | null;
  onTee: (name: string) => void;
  onPick: (hole: number) => void;
  onClose: () => void;
}) {
  const nines = [holes.filter((h) => h <= 9), holes.filter((h) => h > 9)].filter((l) => l.length);
  return (
    <MoreSheet title="Go to hole" onClose={onClose}>
      <div className="space-y-4" data-testid="hole-picker">
        {nines.map((list, i) => (
          <div key={i} className="grid grid-cols-3 gap-2">
            {list.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => onPick(h)}
                aria-current={h === shown ? "true" : undefined}
                className={`relative flex min-h-[4.25rem] flex-col items-center justify-center rounded-2xl border-2 active:bg-sunken ${h === shown ? "border-brand bg-brand-soft" : "border-line bg-white"}`}
                data-testid={`pick-${h}`}
              >
                <span className="num text-[1.75rem] leading-none font-bold text-ink">{h}</span>
                {par?.[h - 1] ? <span className="mt-1 text-xs font-medium text-muted">Par {par[h - 1]}</span> : null}
                {h === playing && (
                  <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white" data-testid="pick-here">
                    You
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}
        {tees.length > 1 && (
          <div data-testid="tee-pick">
            <p className="eyebrow mb-1.5 text-muted">My tees</p>
            <div className="flex gap-2">
              {tees.map((t) => (
                <button key={t} type="button" aria-pressed={t === tee} onClick={() => onTee(t)} className="chip min-h-12 flex-1 text-base">
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </MoreSheet>
  );
}

export function HoleArrow({ href, label, show, dir }: { href: string; label: string; show: boolean; dir: "prev" | "next" }) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={label}
      className={`flex size-12 items-center justify-center rounded-full border border-line-strong bg-white text-ink shadow-[var(--shadow-card)] active:bg-sunken ${show ? "" : "invisible"}`}
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={dir === "prev" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </Link>
  );
}

/** Previous or next hole inside the hole bar at the top of the map. */
function BarArrow({ onClick, label, show, dir }: { onClick: () => void; label: string; show: boolean; dir: "prev" | "next" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`flex size-12 shrink-0 items-center justify-center rounded-full text-ink active:bg-sunken ${show ? "" : "invisible"}`}
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={dir === "prev" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </button>
  );
}

/** Back or front of the green, small, above and below the big middle number. */
function EdgeRow({ label, m, unit }: { label: "Front" | "Back"; m: number | null; unit: Unit }) {
  return (
    <div className="flex items-baseline justify-between gap-1 px-0.5">
      <span className="text-[10px] font-semibold tracking-wider text-muted uppercase">{label}</span>
      <span className="num text-[1.375rem] leading-tight font-bold text-ink-soft" data-testid={`dist-${label.toLowerCase()}`}>
        {formatDistance(m, unit).split(" ")[0]}
      </span>
    </div>
  );
}

/** A label on the map: a distance, with the club under it. Sits on the line of play. */
function pill(L: L, text: string, sub: string | null, tone: "plan" | "next") {
  const border = "#fff";
  // The next shot: the club comes first, big, with the distance smaller under it, so the pick reads at a glance.
  if (tone === "next" && sub) {
    const html = `<div class="map-pill" style="position:absolute;left:0;top:0;transform:translate(-50%,-50%);white-space:nowrap;text-align:center;background:rgba(10,14,12,.9);color:#fff;border:2px solid #fde68a;border-radius:16px;padding:4px 12px 5px;box-shadow:0 2px 8px rgba(0,0,0,.45);font:800 22px/1.1 system-ui">${esc(sub)}<div style="font:700 14px/1.2 system-ui;color:#fde68a;font-variant-numeric:tabular-nums">${esc(text)}</div></div>`;
    return L.divIcon({ className: "", iconSize: [0, 0], iconAnchor: [0, 0], html });
  }
  const html = `<div class="map-pill" style="position:absolute;left:0;top:0;transform:translate(-50%,-50%);white-space:nowrap;text-align:center;background:rgba(17,24,20,.82);color:#fff;border:2px solid ${border};border-radius:${sub ? 14 : 999}px;padding:${sub ? "3px 10px 4px" : "3px 11px"};box-shadow:0 2px 6px rgba(0,0,0,.35);font:800 17px/1.1 system-ui;font-variant-numeric:tabular-nums">${esc(text)}${
    sub ? `<div style="font:600 11px/1.15 system-ui;opacity:.85">${esc(sub)}</div>` : ""
  }</div>`;
  return L.divIcon({ className: "", iconSize: [0, 0], iconAnchor: [0, 0], html });
}

type ClubShape = "wood" | "hybrid" | "iron" | "wedge" | "putter";

/** Which kind of club a recommendation is, for its picture: "3 wood" → wood, "Lob wedge, part swing" → wedge. */
function clubShape(club: string): ClubShape {
  const c = club.toLowerCase();
  if (c.startsWith("putter")) return "putter";
  if (c.startsWith("chip") || c.includes("wedge") || c.includes("°")) return "wedge";
  if (c.includes("driver") || c.includes("wood")) return "wood";
  if (c.includes("hybrid")) return "hybrid";
  return "iron";
}

const halfway = (a: LatLng, b: LatLng): LatLng => ({ lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 });
const num = (m: number, unit: Unit) => formatDistance(m, unit).split(" ")[0];

function HoleMapView({
  hole,
  origin,
  player,
  measureFrom = null,
  plan,
  onMovePoint,
  onAddPoint,
  onMovePin,
  unit,
  greenClub,
  rings = false,
  reach = null,
  ahead = null,
  pin = null,
}: {
  hole: HoleMap;
  origin: LatLng | null;
  player: Fix | null;
  /** Where the player hit from, while they walk to their ball measuring the shot. */
  measureFrom?: LatLng | null;
  plan: Plan | null;
  onMovePoint: (i: number, p: LatLng) => void;
  onAddPoint: (p: LatLng) => void;
  onMovePin: (p: LatLng) => void;
  unit: Unit;
  /** Club for the whole distance to the green (par 3s, or no plan). */
  greenClub: string | null;
  /** 100 and 150 (yards or metres) round the middle of the green. */
  rings?: boolean;
  /** Clubs to draw as arcs from where the player stands. */
  reach?: { name: string; metres: number; spread: number }[] | null;
  /** The group ahead: an unnamed dot with how far away it is. */
  ahead?: (LatLng & { hole: number; metres: number }) | null;
  /** The flag on the green: today's (desk or player), or the middle. Draggable when the player is near the green. */
  pin?: { at: LatLng; hex: string | null; movable: boolean } | null;
}) {
  const moveRef = useRef(onMovePoint);
  moveRef.current = onMovePoint;
  const addRef = useRef(onAddPoint);
  addRef.current = onAddPoint;
  const pinRef = useRef(onMovePin);
  pinRef.current = onMovePin;
  // While a point or the flag is being dragged, nothing under the finger is redrawn (a GPS update would otherwise
  // rebuild the marker mid-drag and it would stick); layers that should have gone are removed when the drag ends.
  const dragging = useRef(false);
  const stale = useRef<Leaflet.LayerGroup[]>([]);
  // Bumped when a drag ends, so anything skipped during it is drawn again.
  const [dragTick, setDragTick] = useState(0);
  const dropStale = () => {
    stale.current.forEach((l) => l.remove());
    stale.current = [];
  };
  const el = useRef<HTMLDivElement>(null);
  const start = greenMiddle(hole) ?? hole.tees[0] ?? { lat: 0, lng: 0 };
  const ready = useLeafletMap(el, start, 17, { rotate: true });
  const fixed = useRef<Leaflet.LayerGroup | null>(null);
  const live = useRef<Leaflet.LayerGroup | null>(null);

  // The hole itself: drawn once.
  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    // Pinch to zoom; the +/- buttons would only crowd the screen. The imagery credit stays, bottom right above the score bar.
    map.zoomControl?.remove();
    map.attributionControl?.setPrefix(false);
    const g = L.layerGroup().addTo(map);
    fixed.current = g;
    live.current = L.layerGroup().addTo(map);
    const mid = greenMiddle(hole);
    for (const t of hole.tees)
      L.marker(ll(t), { icon: dot(L, TEE_COLOUR, "T", 20, "#111"), keyboard: false }).bindTooltip(esc(`${t.name} tee`)).addTo(g);
    for (const k of ["front", "back"] as const) {
      const p = hole.green[k];
      if (p) L.marker(ll(p), { icon: dot(L, GREEN_COLOUR, "", 12), keyboard: false }).bindTooltip(`Green ${k}`).addTo(g);
    }
    if (mid) L.marker(ll(mid), { icon: dot(L, GREEN_COLOUR, "", 12), keyboard: false }).bindTooltip("Middle of green").addTo(g);
    // Long-press (or right-click) on the white line adds a playing point there.
    map.on("contextmenu", (e: Leaflet.LeafletMouseEvent) => {
      if (!dragging.current) addRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    for (const z of hole.hazards)
      L.marker(ll(z), { icon: dot(L, HAZARD_COLOURS[z.type], "", 14), keyboard: false }).bindTooltip(esc(z.label)).addTo(g);
    // Tee at the bottom, green at the top, like a yardage book; the hole fills the screen between the bars.
    const b = holeBounds(hole);
    try {
      map.stop();
      if (hole.tees[0] && mid) pointUp(map, bearing(hole.tees[0], mid));
      if (b) map.fitBounds([ll(b[0]), ll(b[1])], { paddingTopLeft: [40, 120], paddingBottomRight: [40, 110], maxZoom: 18.5, animate: false });
    } catch {}
    return () => {
      g.remove();
      live.current?.remove();
      map.off("contextmenu");
    };
  }, [ready, hole]);

  // The player and marked shots: redrawn as they change.
  useEffect(() => {
    if (!ready || !live.current) return;
    const { L } = ready;
    const g = live.current;
    g.clearLayers();
    if (player) {
      L.circle(ll(player), { radius: player.accuracy, color: "#3b82f6", weight: 1, fillOpacity: 0.15 }).addTo(g);
      L.marker(ll(player), { icon: dot(L, "#2563eb", "", 18), keyboard: false, zIndexOffset: 600 }).bindTooltip("You").addTo(g);
    }
    // Measuring a shot: a white dot where the player hit from, and a dashed line to where they are now.
    if (measureFrom) {
      if (player) L.polyline([ll(measureFrom), ll(player)], { color: "#fff", weight: 3, opacity: 0.95, dashArray: "6 6" }).addTo(g);
      L.marker(ll(measureFrom), { icon: dot(L, "#fff", "", 16, "#111"), keyboard: false }).addTo(g);
    }
  }, [ready, player, hole, measureFrom]);

  // The flag: big enough to grab with a thumb when it can be moved (near the green).
  useEffect(() => {
    if (!ready || !pin || dragging.current) return;
    const { L, map } = ready;
    dropStale();
    const g = L.layerGroup().addTo(map);
    const f = L.marker(ll(pin.at), {
      icon: dot(L, pin.hex ?? GREEN_COLOUR, "⚑", pin.movable ? 34 : 26, pin.hex ? "#111" : "#fff"),
      keyboard: false,
      draggable: pin.movable,
      zIndexOffset: 900,
    }).addTo(g);
    if (pin.movable) {
      f.on("dragstart", () => (dragging.current = true));
      f.on("dragend", () => {
        dragging.current = false;
        setDragTick((t) => t + 1);
        const q = f.getLatLng();
        pinRef.current({ lat: q.lat, lng: q.lng });
      });
    }
    return () => {
      if (dragging.current) stale.current.push(g);
      else g.remove();
    };
  }, [ready, pin, dragTick]);

  // Line of play from the player (or tee) to the green, through any playing points (drag one to move it),
  // with each shot's distance and club on the line.
  const planLayer = useRef<Leaflet.LayerGroup | null>(null);
  useEffect(() => {
    if (!ready || dragging.current) return;
    const { L, map } = ready;
    dropStale();
    const g = L.layerGroup().addTo(map);
    planLayer.current = g;
    try {
      // The line ends at the flag when it has been placed (desk or player), else the middle of the green.
      const mid = pin?.at ?? greenMiddle(hole);
      if (origin && mid) {
        const points = plan?.points ?? [];
        const path = [origin, ...points, mid];
        const whiteLine = L.polyline(path.map(ll), { color: "#fff", weight: 2.5, opacity: 0.9, interactive: false }).addTo(g);
        {
          const shots = plan?.shots ?? [{ metres: haversine(origin, mid), club: greenClub }];
          shots.forEach((s, i) => {
            if (!path[i + 1]) return;
            // The next shot's club is shown big in the distance box with plays-like; its line label keeps the distance.
            L.marker(ll(halfway(path[i], path[i + 1])), {
              icon: pill(L, num(i === path.length - 2 ? haversine(path[i], path[i + 1]) : s.metres, unit), i === 0 ? null : s.club, "plan"),
              keyboard: false,
              interactive: false,
              zIndexOffset: 300,
            }).addTo(g);
          });
        }
        points.forEach((p, i) => {
          const m = L.marker(ll(p), {
            icon: dot(L, "#fff", String(i + 1), 28, "var(--brand, #1f6f43)"),
            draggable: true,
            keyboard: false,
            zIndexOffset: 500,
          }).addTo(g);
          m.on("dragstart", () => (dragging.current = true));
          // The white line and the club arcs follow the point while it moves.
          m.on("drag", () => {
            const q = m.getLatLng();
            path[i + 1] = { lat: q.lat, lng: q.lng };
            whiteLine.setLatLngs(path.map(ll));
            map.fire("teeslot:pointdrag", { i, at: path[i + 1] });
          });
          m.on("dragend", () => {
            dragging.current = false;
            setDragTick((t) => t + 1);
            const q = m.getLatLng();
            moveRef.current(i, { lat: q.lat, lng: q.lng });
          });
        });
      }
    } catch {
      g.clearLayers(); // never let the plan break the map
    }
    return () => {
      if (dragging.current) stale.current.push(g);
      else g.remove();
    };
  }, [ready, plan, origin, hole, unit, greenClub, pin, dragTick]);

  // Rings round the green and club reach arcs, each behind its own switch. Never let them break the map.
  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    const g = L.layerGroup().addTo(map);
    const cleanups: (() => void)[] = [];
    try {
      const mid = greenMiddle(hole);
      const per = unit === "yd" ? 0.9144 : 1;
      if (rings && mid) {
        // Arcs of a third of a circle on the fairway side only (facing back down the hole), none behind the green.
        const corners = hole.hazards.filter((z) => z.type === "dogleg");
        const back = corners.length ? corners.sort((a, b) => haversine(a, mid) - haversine(b, mid))[0] : hole.tees[0];
        const facing = back ? bearing(mid, back) : 180;
        for (const n of [50, 100, 150]) {
          const arc: [number, number][] = [];
          for (let d = -60; d <= 60; d += 3) arc.push(ll(offset(mid, facing + d, n * per)));
          L.polyline(arc, { color: "#fff", weight: 1.5, opacity: 0.85, dashArray: "2 6", interactive: false }).addTo(g);
          // Number at the right-hand end; club names sit on the left.
          L.marker(ll(offset(mid, facing - 64, n * per)), { icon: tag(L, String(n), "#fff"), interactive: false, keyboard: false }).addTo(g);
        }
      }
      if (reach?.length && origin && mid) {
        // Each arc sits across the white line where that club would land (the line runs from the player or tee
        // through the playing points to the flag), as wide as that club's shots spread: plain curved lines, widest
        // for the driver. The names stand in one column on the left, each level with its arc, big enough to read
        // without glasses. An arc that doesn't fit on the screen, or whose name has no room, waits for a zoom.
        const line: LatLng[] = [origin, ...(plan?.points ?? []), pin?.at ?? mid];
        const half = (c: { metres: number; spread: number }) => (Math.atan2(c.spread, c.metres) * 180) / Math.PI;
        const tags = L.layerGroup().addTo(g);
        type Box = { x0: number; y0: number; x1: number; y1: number };
        const hits = (a: Box, b: Box) => a.x0 < b.x1 + 4 && b.x0 < a.x1 + 4 && a.y0 < b.y1 + 4 && b.y0 < a.y1 + 4;
        const place = () => {
          try {
            tags.clearLayers();
            const size = map.getSize();
            const box = map.getContainer().getBoundingClientRect();
            const screen = document.querySelectorAll('[data-testid="green-distances"], [data-testid="rail"], [data-testid="wind"], [data-testid="strip-scorecard"], .map-pill');
            const taken: Box[] = Array.from(screen).map((e) => {
              const r = e.getBoundingClientRect();
              return { x0: r.left - box.left, y0: r.top - box.top, x1: r.right - box.left, y1: r.bottom - box.top };
            });
            // Below the hole bar and its chips (pace, rough map), however many show.
            const topEl = document.querySelector('[data-testid="hole-top"]');
            const top = topEl ? topEl.getBoundingClientRect().bottom - box.top + 4 : 125;
            const inView = (p: Leaflet.Point) => p.x > 4 && p.x < size.x - 4 && p.y > top && p.y < size.y - 4;
            const arcs = reach
              .map((c) => {
                const at = arcCentre(line, c.metres);
                if (!at) return null;
                const b = bearing(origin, at);
                const h = half(c);
                const pts: LatLng[] = [];
                for (let i = 0; i <= 16; i++) pts.push(offset(origin, b - h + (2 * h * i) / 16, c.metres));
                const px = pts.map((p) => map.latLngToContainerPoint(ll(p)));
                if (!inView(map.latLngToContainerPoint(ll(at)))) return null;
                const left = px.reduce((m, p) => (p.x < m.x ? p : m), px[0]);
                const rightEnd = px.reduce((m, p) => (p.x > m.x ? p : m), px[0]);
                return { c, pts, left, right: rightEnd };
              })
              .filter((a): a is NonNullable<typeof a> => !!a);
            if (!arcs.length) return;
            // One column: every name's right edge lines up just left of the leftmost arc end (or from the screen edge
            // when that is too far left).
            const wide = (name: string) => 26 + 11 * name.length;
            const maxW = Math.max(...arcs.map((a) => wide(clubShort(a.c.name))));
            let right = Math.max(8 + maxW, Math.min(...arcs.map((a) => a.left.x)) - 10);
            // Level with its arc where there is room; where arcs sit close together (a long hole seen whole) the
            // names spread out just enough to stay apart, each joined to its arc by a thin line.
            const rows = [...arcs].sort((a, b) => a.left.y - b.left.y).map((a) => ({ ...a, y: (a.left.y + a.right.y) / 2 }));
            rows.forEach((r, i) => i && (r.y = Math.max(r.y, rows[i - 1].y + 34)));
            const lift = rows.reduce((t, r, i) => t + (r.y - (rows[i].left.y + rows[i].right.y) / 2), 0) / rows.length;
            rows.forEach((r) => (r.y -= lift));
            // The boxes down the left (wind, distances): when a name would sit on one, the whole column moves just
            // right of it, so the names stay in one line.
            // When a name would sit on one of the boxes down the left (wind, distances), the column goes to the right
            // of the arcs instead if there is room there, else just right of that box, so the names stay in one line.
            const clash = (x0: number, x1: number) =>
              taken.some((t) => rows.some((r) => r.y + 14 > t.y0 - 4 && r.y - 14 < t.y1 + 4 && x0 < t.x1 + 4 && t.x0 < x1 + 4));
            let side: "left" | "right" = "left";
            if (clash(right - maxW, right)) {
              const x0 = Math.max(...arcs.map((a) => a.right.x)) + 10;
              if (x0 + maxW < size.x - 4 && !clash(x0, x0 + maxW)) {
                side = "right";
                right = x0;
              } else {
                for (const t of taken.filter((t) => t.x0 < size.x / 3)) {
                  if (rows.some((r) => r.y + 14 > t.y0 - 4 && r.y - 14 < t.y1 + 4) && right - maxW < t.x1 + 6) right = t.x1 + 6 + maxW;
                }
              }
            }
            rows.forEach((a) => {
              const name = clubShort(a.c.name);
              const w = wide(name);
              const y = a.y;
              const b: Box = side === "left" ? { x0: right - w, x1: right, y0: y - 14, y1: y + 14 } : { x0: right, x1: right + w, y0: y - 14, y1: y + 14 };
              const end = side === "left" ? a.left : a.right;
              if (b.y0 < top || b.y1 > size.y - 4 || taken.some((t) => hits(b, t))) return;
              taken.push(b);
              const arc = a.pts.map(ll);
              L.polyline(arc, { color: "#111", weight: 6, opacity: 0.35, interactive: false }).addTo(tags);
              L.polyline(arc, { color: "#fde68a", weight: 3, opacity: 0.95, interactive: false }).addTo(tags);
              if (Math.abs(y - end.y) > 4 || Math.abs(end.x - right) > 14) {
                const lead = [L.point(side === "left" ? right + 2 : right - 2, y), end].map((q) => map.containerPointToLatLng(q));
                L.polyline(lead, { color: "#fde68a", weight: 1.5, opacity: 0.8, interactive: false }).addTo(tags);
              }
              L.marker(map.containerPointToLatLng(L.point(right, y)), { icon: clubTag(L, name, side), interactive: false, keyboard: false, zIndexOffset: 200 }).addTo(tags);
            });
          } catch {
            tags.clearLayers();
          }
        };
        place();
        map.on("moveend", place);
        // While a playing point is dragged, the arcs follow the line under the finger.
        const follow = (e: Leaflet.LeafletEvent) => {
          const { i, at } = e as unknown as { i: number; at: LatLng };
          if (line[i + 1]) line[i + 1] = at;
          place();
        };
        map.on("teeslot:pointdrag", follow);
        cleanups.push(() => {
          map.off("moveend", place);
          map.off("teeslot:pointdrag", follow);
        });
      }
    } catch {
      g.clearLayers();
    }
    return () => {
      cleanups.forEach((f) => f());
      g.remove();
    };
  }, [ready, hole, origin, rings, reach, unit, plan, pin, dragTick]);

  // The group ahead, as an unnamed purple dot with its distance (and hole, when it is on the next one).
  useEffect(() => {
    if (!ready || !ahead) return;
    const { L, map } = ready;
    const g = L.layerGroup().addTo(map);
    try {
      L.marker(ll(ahead), { icon: dot(L, "#7c3aed", "", 16), keyboard: false, interactive: false, zIndexOffset: 550 }).addTo(g);
      const label = `Group ahead ${num(ahead.metres, unit)}${ahead.hole !== hole.hole ? ` · hole ${ahead.hole}` : ""}`;
      L.marker(ll(ahead), { icon: tag(L, label, "#ede9fe", "below"), keyboard: false, interactive: false }).addTo(g);
    } catch {
      g.clearLayers();
    }
    return () => {
      g.remove();
    };
  }, [ready, ahead, unit, hole]);

  // Close to the green (50 yards), zoom in on it once, so the player sees its shape and where they stand.
  const closeUp = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || !player) return;
    try {
      const mid = greenMiddle(hole);
      if (!mid || closeUp.current === hole.hole || haversine(player, mid) > 50 * 0.9144) return;
      closeUp.current = hole.hole;
      const pts = [hole.green.front, hole.green.back, mid, player].filter(Boolean).map((p) => ll(p!));
      ready.map.fitBounds(ready.L.latLngBounds(pts), { paddingTopLeft: [150, 150], paddingBottomRight: [90, 130], maxZoom: 20 });
    } catch {}
  }, [ready, player, hole]);

  return <div ref={el} className="hole-map absolute inset-0 z-0 bg-neutral-800" data-testid="hole-map" aria-label={`Map of hole ${hole.hole}`} />;
}

/** The plan in the More sheet: each shot's distance, club and plays-like, and what is left to the green. */
function PlanCard({ plan, unit, onReset }: { plan: Plan; unit: Unit; onReset: () => void }) {
  return (
    <section data-testid="plan">
      <div className="flex items-center justify-between">
        <h2 className="eyebrow text-muted">Plan</h2>
        {plan.custom ? (
          <button type="button" className="btn-ghost btn-sm -mr-2" onClick={onReset} data-testid="plan-reset">
            Reset
          </button>
        ) : (
          <span className="text-xs text-faint">Drag a number on the map to move it</span>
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
                  Plays like {formatDistance(x.plays.metres, unit)}
                  {playsParts(x.plays, unit) && <> ({playsParts(x.plays, unit)})</>}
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

function MoreSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="relative max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="more-sheet"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong" aria-hidden />
        <button type="button" aria-label="Close" className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-full bg-sunken text-xl text-muted" onClick={onClose}>
          ×
        </button>
        <h2 className="mb-3 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/**
 * The wind felt on this hole, drawn as the map shows it (tee at the bottom, green at the top): the arrow points the
 * way the wind blows. Steady wind in mph is the big number; gusts show small, only when strong. Never "Calm".
 */
function WindBox({ wind, from, to, onClick, open }: { wind: Wind; from: LatLng; to: LatLng; onClick: () => void; open: boolean }) {
  const turn = (wind.fromDeg + 180 - bearing(from, to) + 360) % 360;
  const speed = mph(wind.kmh);
  const gust = strongGustMph(wind.kmh, wind.gustKmh);
  const word = windWord(wind, from, to);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={`Wind ${speed} mph, ${word}${gust ? `, gusts ${gust} mph` : ""}`}
      className="pointer-events-auto flex w-full items-center gap-2 rounded-[var(--radius-card)] bg-white/95 px-2 py-2 text-left shadow-[var(--shadow-raised)] backdrop-blur-xl"
      data-testid="wind"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand text-white" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-7" style={{ transform: `rotate(${turn}deg)` }} fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20V4M6 10l6-6 6 6" />
        </svg>
      </span>
      <span className="min-w-0 leading-none">
        <span className="block whitespace-nowrap">
          <b className="num text-2xl text-ink" data-testid="wind-speed">{speed}</b>
          <span className="text-sm font-semibold text-muted"> mph</span>
        </span>
        <span className="mt-1 block text-xs leading-tight font-semibold text-muted" data-testid="wind-word">{word}</span>
        {gust && (
          <span className="num mt-0.5 block text-[11px] font-semibold text-amber-700" data-testid="wind-gust">
            Gusts {gust}
          </span>
        )}
      </span>
    </button>
  );
}

/** The wind in words, for the tip next to the strip: "Wind 6 mph, left to right. 25°C." */
function windText(wind: Wind, temp: number | null, from: LatLng, to: LatLng): string {
  const word = windWord(wind, from, to);
  const said = word === "Into you" ? "into you" : word === "Helping" ? "behind you" : word.toLowerCase();
  const gust = strongGustMph(wind.kmh, wind.gustKmh);
  return `Wind ${mph(wind.kmh)} mph, ${said}.${gust ? ` Gusts up to ${gust} mph.` : ""}${temp != null ? ` ${temp}°C.` : ""} The wind you feel on this hole; the arrow shows where it blows.`;
}

/** What made up a plays-like number, in the player's unit: "wind +11, downhill −16". */
function playsParts(p: { rise: number; wind: number; air?: number }, unit: Unit): string {
  const n = (m: number) => Math.round(unit === "yd" ? m / 0.9144 : m);
  const sign = (v: number) => (v > 0 ? `+${v}` : `−${Math.abs(v)}`);
  const parts: string[] = [];
  if (p.wind && n(p.wind)) parts.push(`wind ${sign(n(p.wind))}`);
  if (p.rise && n(p.rise)) parts.push(`${p.rise > 0 ? "uphill" : "downhill"} ${sign(n(p.rise))}`);
  if (p.air && n(p.air)) parts.push(`${p.air > 0 ? "heavy air" : "thin air"} ${sign(n(p.air))}`);
  return parts.join(", ");
}

type Layers = { rings: boolean; reach: boolean };
// v2 (21 Dec 2026): club arcs became on by default for everyone, so earlier saved choices start afresh.
const LAYERS_KEY = "teeslot:map-layers-v2";
const AWAKE_KEY = "teeslot:keep-awake";
function readLayers(reachDefault = false): Layers {
  try {
    const v = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? "null") as Partial<Layers> | null;
    if (v && typeof v === "object") return { rings: v.rings !== false, reach: typeof v.reach === "boolean" ? v.reach : reachDefault };
  } catch {}
  return { rings: true, reach: reachDefault };
}

function LayerSwitch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span>{label}</span>
      <input type="checkbox" role="switch" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={on} onChange={onChange} />
    </label>
  );
}

/** A small text label on the map (ring yardage, club name), readable over grass and trees. */
function tag(L: L, text: string, colour: string, align: "centre" | "right" | "left" | "below" = "centre") {
  // "right": the text ends at the point (sits to its left); "left": the text starts there.
  const x = align === "right" ? "-100%" : align === "left" ? "0" : "-50%";
  const y = align === "below" ? "14px" : "-50%";
  const html = `<div style="position:absolute;left:0;top:0;transform:translate(${x},${y});white-space:nowrap;color:${colour};font:700 12px/1 system-ui;text-shadow:0 1px 2px rgba(0,0,0,.9),0 0 4px rgba(0,0,0,.6)">${esc(text)}</div>`;
  return L.divIcon({ className: "", iconSize: [0, 0], iconAnchor: [0, 0], html });
}

/**
 * A big, bold club name (Dr, 3W, 5i) in white on a dark pill, for the end of a reach arc: readable at arm's length
 * without glasses. "left" puts the pill to the left of the arc's end, "right" to its right.
 */
function clubTag(L: L, text: string, side: "left" | "right" | "center") {
  const x = side === "left" ? "calc(-100% - 4px)" : side === "center" ? "-50%" : "4px";
  const html = `<div style="position:absolute;left:0;top:0;transform:translate(${x},-50%);white-space:nowrap;background:rgba(10,14,12,.9);color:#fff;border:2px solid #fde68a;border-radius:999px;padding:2px 9px;box-shadow:0 2px 6px rgba(0,0,0,.45);font:800 19px/1.15 system-ui">${esc(text)}</div>`;
  return L.divIcon({ className: "", iconSize: [0, 0], iconAnchor: [0, 0], html });
}

// Club heads on a 24 × 24 grid, chunky enough to tell apart at a glance: round wood, smaller hybrid, flat iron blade,
// taller wedge blade, long flat putter.
const CLUB_HEAD: Record<ClubShape, string> = {
  wood: "M3.5 18.3c0-2.6 3-4.6 6.9-4.6 3.9 0 7.1 2 7.1 4.6 0 2.5-3.2 4.2-7.1 4.2-3.9 0-6.9-1.7-6.9-4.2z",
  hybrid: "M4.5 18.6c0-2 2.5-3.6 5.7-3.6s5.8 1.6 5.8 3.6-2.6 3.4-5.8 3.4-5.7-1.4-5.7-3.4z",
  iron: "M4.2 16.4c0-.6.5-1 1.1-.9l10.4 1.6c.6.1.9.6.8 1.2l-.6 3.1c-.1.5-.6.9-1.1.8L5.1 21c-.5-.1-.9-.5-.9-1z",
  wedge: "M4.2 15c0-.6.5-1 1.1-.9l9.9 1.6c.6.1 1 .7.9 1.3l-1 4.9c-.1.5-.6.9-1.1.8l-8.9-1.3c-.5-.1-.9-.5-.9-1z",
  putter: "M3 18.2c0-.4.3-.7.7-.7h13.1c.4 0 .7.3.7.7v2.6c0 .4-.3.7-.7.7H3.7c-.4 0-.7-.3-.7-.7z",
};

/** A simple club picture (shaft and head) for the kind of club: wood, hybrid, iron, wedge or putter. */
function ClubIcon({ shape, className }: { shape: ClubShape; className?: string }) {
  const shaft = shape === "putter" ? "M19 2L11 17.5" : shape === "wood" || shape === "hybrid" ? "M20 2L13 15" : "M20 2L14.5 16.5";
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d={shaft} stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <path d={CLUB_HEAD[shape]} fill="currentColor" />
    </svg>
  );
}

/** A recommendation, short enough for the distance box: "7 iron"; "Lob wedge, part swing" → "LW" + "part swing". */
function clubWords(club: string): { main: string; sub: string | null } {
  const part = /, part swing$/.exec(club);
  if (part) return { main: clubShort(club.slice(0, part.index)), sub: "part swing" };
  if (club === "Chip or pitch") return { main: "Chip", sub: "or pitch" };
  if (club === "Putter or chip") return { main: "Putter", sub: "or chip" };
  return { main: club.length > 8 ? clubShort(club) : club, sub: null };
}

/** The club for the next shot, with its picture, under the distances: big and bold, readable without glasses. */
function NextClub({ club }: { club: string }) {
  const { main, sub } = clubWords(club);
  return (
    <div className="mt-2 border-t border-line pt-1.5" data-testid="next-club">
      <span className="block text-[10px] font-semibold tracking-wider text-muted uppercase">Next shot</span>
      <span className="flex items-center justify-center gap-1">
        <ClubIcon shape={clubShape(club)} className="size-7 shrink-0 text-brand" />
        <span className="text-[1.375rem] leading-tight font-extrabold text-ink">{main}</span>
      </span>
      {sub && <span className="block text-[11px] leading-tight font-semibold text-muted">{sub}</span>}
    </div>
  );
}
