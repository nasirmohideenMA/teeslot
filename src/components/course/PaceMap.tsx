"use client";

import { useEffect, useRef } from "react";
import { greenMiddle, holeBounds, type HoleMap, type LatLng } from "@/lib/course";
import { dot, esc, ll, useLeafletMap } from "./leaflet";

export type Spot = LatLng & { label: string; slow: boolean };

/** Staff overview: every hole faintly, and a marker per group on the course. */
export default function PaceMap({ holes, spots }: { holes: HoleMap[]; spots: Spot[] }) {
  const el = useRef<HTMLDivElement>(null);
  const first = holes.map(holeBounds).find(Boolean);
  const ready = useLeafletMap(el, first ? first[0] : { lat: 20.6, lng: 78.9 }, 15);
  const fitted = useRef(false);

  useEffect(() => {
    if (!ready) return;
    const { L, map } = ready;
    const g = L.layerGroup().addTo(map);
    const pts: [number, number][] = [];
    for (const h of holes) {
      const m = greenMiddle(h);
      if (h.tees[0] && m) L.polyline([ll(h.tees[0]), ll(m)], { color: "#fff", weight: 2, opacity: 0.5 }).addTo(g);
      if (m) {
        L.marker(ll(m), { icon: dot(L, "rgba(255,255,255,.8)", String(h.hole), 18, "#111"), interactive: false }).addTo(g);
        pts.push(ll(m));
      }
      if (h.tees[0]) pts.push(ll(h.tees[0]));
    }
    for (const s of spots) {
      L.marker(ll(s), { icon: dot(L, s.slow ? "#dc2626" : "#2563eb", "", 18) })
        .bindTooltip(esc(s.label), { permanent: true, direction: "right", offset: [10, 0] })
        .addTo(g);
      pts.push(ll(s));
    }
    // Fit once; after that keep whatever zoom the staff member chose while the page refreshes.
    if (pts.length && !fitted.current) map.fitBounds(pts, { padding: [30, 30], maxZoom: 17 });
    fitted.current = true;
    return () => {
      g.remove();
    };
  }, [ready, holes, spots]);

  return <div ref={el} className="relative z-0 h-[28rem] w-full rounded-xl bg-neutral-800" data-testid="pace-map" />;
}
