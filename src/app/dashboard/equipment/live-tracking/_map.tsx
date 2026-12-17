"use client";

import { useEffect, useRef } from "react";
import type * as LeafletType from "leaflet";
import type { VehicleData } from "./_client";

// ── Status colors ─────────────────────────────────────────────────────────────
const STATUS_COLOR: Record<VehicleData["status"], string> = {
  moving:  "#16a34a",
  idle:    "#d97706",
  stopped: "#4b5563",
  offline: "#dc2626",
};

// ── Build truck DivIcon HTML ──────────────────────────────────────────────────
function makeTruckHtml(status: VehicleData["status"], heading: number, name: string): string {
  const bg = STATUS_COLOR[status];
  const isMoving = status === "moving";

  const pulse = isMoving
    ? `<div style="position:absolute;inset:-7px;border-radius:50%;border:2px solid ${bg};opacity:0.35;animation:trk-pulse 1.8s ease-in-out infinite;pointer-events:none;"></div>`
    : "";

  const arrow = isMoving
    ? `<div style="position:absolute;top:-12px;left:50%;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:10px solid ${bg};transform:translateX(-50%) rotate(${heading}deg);transform-origin:5px 21px;filter:drop-shadow(0 1px 1px rgba(0,0,0,0.3));"></div>`
    : "";

  const shortName = name.length > 12 ? name.slice(0, 11) + "…" : name;

  return `
    <style>.trk-icon{display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer}
    @keyframes trk-pulse{0%,100%{transform:scale(1);opacity:.35}50%{transform:scale(1.5);opacity:.1}}</style>
    <div class="trk-icon">
      <div style="position:relative;width:36px;height:36px;">
        ${pulse}${arrow}
        <div style="position:relative;z-index:2;width:36px;height:36px;border-radius:50%;background:${bg};border:3px solid rgba(255,255,255,0.9);box-shadow:0 2px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;overflow:hidden;">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="white">
            <rect x="6" y="2" width="12" height="10" rx="2.5"/>
            <rect x="5" y="11" width="14" height="9" rx="1.5"/>
            <rect x="8" y="1" width="8" height="2" rx="1"/>
            <rect x="7" y="19" width="10" height="2" rx="1"/>
            <rect x="3" y="4" width="3" height="5" rx="1" fill="rgba(0,0,0,0.3)"/>
            <rect x="3" y="14" width="3" height="5" rx="1" fill="rgba(0,0,0,0.3)"/>
            <rect x="18" y="4" width="3" height="5" rx="1" fill="rgba(0,0,0,0.3)"/>
            <rect x="18" y="14" width="3" height="5" rx="1" fill="rgba(0,0,0,0.3)"/>
          </svg>
        </div>
      </div>
      <div style="background:rgba(26,51,83,0.88);color:#fff;font-size:9px;font-weight:700;padding:2px 5px;border-radius:4px;white-space:nowrap;letter-spacing:0.4px;box-shadow:0 1px 3px rgba(0,0,0,0.35);pointer-events:none;">${shortName}</div>
    </div>`;
}

// ── Map component (pure Leaflet, no react-leaflet) ────────────────────────────
interface Props {
  vehicles: VehicleData[];
  selected: VehicleData | null;
  onSelect: (v: VehicleData) => void;
}

export default function TrackingMap({ vehicles, selected, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef       = useRef<LeafletType.Map | null>(null);
  const LRef         = useRef<typeof LeafletType | null>(null);

  // ── Init map once ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    import("leaflet").then((L) => {
      if (!containerRef.current || mapRef.current) return;

      LRef.current = L;

      // Fix default icon paths
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl:       "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl:     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      const map = L.map(containerRef.current, {
        center: [-6.2088, 106.8456],
        zoom: 11,
        zoomControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      mapRef.current = map;

      // Add initial markers
      addMarkers(L, map, vehicles, onSelect);

      // Fit bounds
      if (vehicles.length > 0) {
        const bounds = L.latLngBounds(vehicles.map(v => [v.lat, v.lng] as [number, number]));
        if (bounds.isValid()) map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      }
    });

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Re-render markers when vehicles change ─────────────────────────────────
  useEffect(() => {
    const L   = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    // Remove all existing markers
    map.eachLayer(layer => {
      if (layer instanceof L.Marker) layer.remove();
    });

    // Add fresh markers
    addMarkers(L, map, vehicles, onSelect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicles]);

  // ── Fly to selected vehicle ────────────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current || !selected) return;
    mapRef.current.flyTo([selected.lat, selected.lng], 16, { duration: 1.2 });
  }, [selected]);

  return (
    <div ref={containerRef} style={{ height: "100%", width: "100%", zIndex: 0 }} />
  );
}

// ── Helper: add markers ───────────────────────────────────────────────────────
function addMarkers(
  L: typeof LeafletType,
  map: LeafletType.Map,
  vehicles: VehicleData[],
  onSelect: (v: VehicleData) => void,
): void {
  vehicles.forEach(v => {
    const icon = L.divIcon({
      className:   "",
      html:        makeTruckHtml(v.status, v.heading, v.name),
      iconSize:    [36, 58],
      iconAnchor:  [18, 36],
      popupAnchor: [0, -40],
    });

    L.marker([v.lat, v.lng], { icon, zIndexOffset: v.status === "moving" ? 500 : 0 })
      .bindPopup(`
        <div style="font-size:12px;min-width:160px;line-height:1.6">
          <div style="font-weight:700;color:#1a3353;margin-bottom:4px">${v.name}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${STATUS_COLOR[v.status]};flex-shrink:0"></span>
            <span style="color:#374151">${v.statusStr ?? v.status}</span>
          </div>
          ${v.speed > 0 ? `<div style="color:#6b7280">🚀 ${v.speed} km/j</div>` : ""}
          ${(v.mileage ?? 0) > 0 ? `<div style="color:#6b7280">📍 ${(v.mileage ?? 0).toFixed(1)} km hari ini</div>` : ""}
          <div style="color:#9ca3af;font-size:10px;margin-top:4px">${new Date(v.lastUpdate).toLocaleString("id-ID")}</div>
          <div style="color:#9ca3af;font-size:10px">IMEI: ${v.imei}</div>
        </div>`)
      .on("click", () => onSelect(v))
      .addTo(map);
  });
}
