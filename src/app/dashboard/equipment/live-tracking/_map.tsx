"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import type { VehicleData } from "./_client";

// Fix default marker icons — Next.js App Router breaks webpack asset resolution
// Use CDN URLs instead of local file resolution
const fixLeafletIcons = () => {
  // Only run once in browser
  if (typeof window === "undefined") return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
    iconUrl:       "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
    shadowUrl:     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  });
};

// ── Status colors ─────────────────────────────────────────────────────────────
const STATUS_COLOR: Record<VehicleData["status"], string> = {
  moving:  "#16a34a",   // green-600
  idle:    "#d97706",   // amber-600
  stopped: "#4b5563",   // gray-600
  offline: "#dc2626",   // red-600
};

const STATUS_BORDER: Record<VehicleData["status"], string> = {
  moving:  "#bbf7d0",
  idle:    "#fde68a",
  stopped: "#d1d5db",
  offline: "#fecaca",
};

// ── Truck icon using DivIcon ──────────────────────────────────────────────────
function makeTruckIcon(status: VehicleData["status"], heading: number, name: string): L.DivIcon {
  const bg     = STATUS_COLOR[status];
  const border = STATUS_BORDER[status];
  const isMoving = status === "moving";

  // Truck SVG top-down view — no rotation on truck body, just the arrow indicator
  const truckBody = `
    <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="white">
      <!-- cab -->
      <rect x="6" y="2"  width="12" height="10" rx="2.5"/>
      <!-- body -->
      <rect x="5" y="11" width="14" height="9"  rx="1.5"/>
      <!-- front bumper -->
      <rect x="8" y="1"  width="8"  height="2"  rx="1"/>
      <!-- rear bumper -->
      <rect x="7" y="19" width="10" height="2"  rx="1"/>
      <!-- left wheels -->
      <rect x="3" y="4"  width="3"  height="5"  rx="1" fill="rgba(0,0,0,0.35)"/>
      <rect x="3" y="14" width="3"  height="5"  rx="1" fill="rgba(0,0,0,0.35)"/>
      <!-- right wheels -->
      <rect x="18" y="4"  width="3" height="5"  rx="1" fill="rgba(0,0,0,0.35)"/>
      <rect x="18" y="14" width="3" height="5"  rx="1" fill="rgba(0,0,0,0.35)"/>
    </svg>`;

  // Direction arrow — only show when moving
  const arrow = isMoving
    ? `<div style="
        position:absolute;
        width:0;height:0;
        border-left:5px solid transparent;
        border-right:5px solid transparent;
        border-bottom:9px solid ${bg};
        top:-11px;left:50%;
        transform:translateX(-50%) rotate(${heading}deg);
        transform-origin:5px 20px;
        filter:drop-shadow(0 1px 1px rgba(0,0,0,0.3));
      "></div>`
    : "";

  // Pulse ring for moving vehicles
  const pulse = isMoving
    ? `<div style="
        position:absolute;inset:-7px;border-radius:50%;
        border:2px solid ${bg};
        opacity:0.4;
        animation:trk-pulse 1.8s ease-in-out infinite;
      "></div>`
    : "";

  const shortName = name.length > 12 ? name.slice(0, 11) + "…" : name;

  return L.divIcon({
    className: "",
    html: `
      <style>
        @keyframes trk-pulse {
          0%,100% { transform:scale(1); opacity:.4; }
          50%      { transform:scale(1.4); opacity:.1; }
        }
      </style>
      <div style="display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;">
        <div style="position:relative;width:38px;height:38px;">
          ${pulse}
          ${arrow}
          <div style="
            position:relative;z-index:2;
            width:38px;height:38px;border-radius:50%;
            background:${bg};
            border:3px solid ${border};
            box-shadow:0 2px 8px rgba(0,0,0,0.4);
            display:flex;align-items:center;justify-content:center;
            overflow:hidden;
          ">
            ${truckBody}
          </div>
        </div>
        <div style="
          background:rgba(26,51,83,0.9);
          color:#fff;
          font-size:9px;font-weight:700;
          padding:2px 6px;border-radius:4px;
          white-space:nowrap;letter-spacing:0.5px;
          box-shadow:0 1px 4px rgba(0,0,0,0.4);
          pointer-events:none;
        ">${shortName}</div>
      </div>
    `,
    iconSize:   [38, 60],
    iconAnchor: [19, 38],
    popupAnchor:[0, -42],
  });
}

// ── Fly to selected ───────────────────────────────────────────────────────────
function FlyToSelected({ vehicle }: { vehicle: VehicleData | null }) {
  const map = useMap();
  useEffect(() => {
    if (vehicle) map.flyTo([vehicle.lat, vehicle.lng], 16, { duration: 1.2 });
  }, [vehicle, map]);
  return null;
}

// ── Map component ─────────────────────────────────────────────────────────────
interface Props {
  vehicles: VehicleData[];
  selected: VehicleData | null;
  onSelect: (v: VehicleData) => void;
}

export default function TrackingMap({ vehicles, selected, onSelect }: Props) {
  const defaultCenter: [number, number] = [-6.2088, 106.8456];
  const mapRef = useRef<L.Map | null>(null);
  const [mounted, setMounted] = useState(false);

  // Ensure we only render Leaflet in browser, after DOM is ready
  useEffect(() => {
    fixLeafletIcons();
    setMounted(true);
  }, []);

  // Fit all markers on first load
  useEffect(() => {
    if (!mapRef.current || vehicles.length === 0) return;
    const latlngs = vehicles.map(v => [v.lat, v.lng] as [number, number]);
    const bounds = L.latLngBounds(latlngs);
    if (bounds.isValid()) {
      mapRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    }
  }, [vehicles.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted) {
    return (
      <div className="flex items-center justify-center h-full bg-gray-50">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#1a3353] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-sm text-gray-500">Memuat peta…</p>
        </div>
      </div>
    );
  }

  return (
    <MapContainer
      center={defaultCenter}
      zoom={11}
      style={{ height: "100%", width: "100%", zIndex: 0 }}
      ref={mapRef}
      zoomControl={true}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />

      <FlyToSelected vehicle={selected} />

      {vehicles.map(v => (
        <Marker
          key={v.imei}
          position={[v.lat, v.lng]}
          icon={makeTruckIcon(v.status, v.heading, v.name)}
          eventHandlers={{ click: () => onSelect(v) }}
          zIndexOffset={selected?.imei === v.imei ? 1000 : v.status === "moving" ? 500 : 0}
        >
          <Popup>
            <div style={{ fontSize: 12, minWidth: 160, lineHeight: 1.5 }}>
              <div style={{ fontWeight: 700, color: "#1a3353", marginBottom: 4 }}>{v.name}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <span style={{
                  display: "inline-block",
                  width: 8, height: 8, borderRadius: "50%",
                  background: STATUS_COLOR[v.status],
                  flexShrink: 0,
                }} />
                <span style={{ color: "#374151" }}>{v.statusStr ?? v.status}</span>
              </div>
              {v.speed > 0 && <div style={{ color: "#6b7280" }}>🚀 {v.speed} km/j</div>}
              {v.mileage !== undefined && v.mileage > 0 && (
                <div style={{ color: "#6b7280" }}>📍 {v.mileage.toFixed(1)} km hari ini</div>
              )}
              <div style={{ color: "#9ca3af", fontSize: 10, marginTop: 4 }}>
                {new Date(v.lastUpdate).toLocaleString("id-ID")}
              </div>
              <div style={{ color: "#9ca3af", fontSize: 10 }}>IMEI: {v.imei}</div>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
