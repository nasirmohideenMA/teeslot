"use client";

import { useEffect, useState, type RefObject } from "react";
import type * as Leaflet from "leaflet";
import type { HazardType, LatLng } from "@/lib/course";
import "leaflet/dist/leaflet.css";

export type L = typeof Leaflet;

const TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ATTRIBUTION = "Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community";

/**
 * A satellite map in the given element. Leaflet only runs in the browser, so it is loaded
 * here on first use (never on the server). Returns nothing until the map is ready.
 */
export function useLeafletMap(ref: RefObject<HTMLDivElement | null>, center: LatLng, zoom = 16) {
  const [ready, setReady] = useState<{ L: L; map: Leaflet.Map } | null>(null);
  useEffect(() => {
    let map: Leaflet.Map | null = null;
    let gone = false;
    import("leaflet").then((mod) => {
      const L = (mod.default ?? mod) as L;
      if (gone || !ref.current) return;
      map = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lng], zoom);
      L.tileLayer(TILES, { maxZoom: 20, maxNativeZoom: 19, attribution: ATTRIBUTION }).addTo(map);
      setReady({ L, map });
    });
    return () => {
      gone = true;
      map?.remove();
    };
    // The map is made once; later moves are done by the screens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ready;
}

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A round marker with an optional letter, e.g. "T" for a tee. */
export function dot(L: L, color: string, text = "", size = 20, textColor = "#fff") {
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.5);color:${textColor};font:600 ${Math.round(size * 0.5)}px/1 system-ui;display:flex;align-items:center;justify-content:center">${esc(text)}</div>`,
  });
}

export const HAZARD_COLOURS: Record<HazardType, string> = {
  bunker: "#d9c27a",
  water: "#2b7bd6",
  dogleg: "#ef8a17",
  other: "#8a8f98",
};

export const GREEN_COLOUR = "#16a34a";
export const TEE_COLOUR = "#ffffff";

export const ll = (p: LatLng): [number, number] => [p.lat, p.lng];
