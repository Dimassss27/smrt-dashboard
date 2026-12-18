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

// ── Build truck 3D DivIcon HTML ───────────────────────────────────────────────
function makeTruckHtml(status: VehicleData["status"], name: string): string {
  const colors: Record<VehicleData["status"], { body: string; roof: string; shadow: string; ring: string }> = {
    moving:  { body: "#2563eb", roof: "#1d4ed8", shadow: "#1e3a8a", ring: "#3b82f6" },
    idle:    { body: "#d97706", roof: "#b45309", shadow: "#78350f", ring: "#f59e0b" },
    stopped: { body: "#4b5563", roof: "#374151", shadow: "#1f2937", ring: "#6b7280" },
    offline: { body: "#dc2626", roof: "#b91c1c", shadow: "#7f1d1d", ring: "#ef4444" },
  };
  const c = colors[status];
  const isMoving = status === "moving";
  const shortName = name.length > 12 ? name.slice(0, 11) + "…" : name;

  const pulse = isMoving
    ? `<div style="position:absolute;inset:-8px;border-radius:50%;border:2.5px solid ${c.ring};opacity:0.4;animation:trk-pulse 1.6s ease-in-out infinite;pointer-events:none;"></div>
       <div style="position:absolute;inset:-16px;border-radius:50%;border:2px solid ${c.ring};opacity:0.15;animation:trk-pulse 1.6s ease-in-out 0.4s infinite;pointer-events:none;"></div>`
    : "";

  // 3D isometric truck using CSS/SVG — matches the blue truck shape in your image
  const truckSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="44" height="32" viewBox="0 0 88 56">
      <!-- Shadow / ground -->
      <ellipse cx="44" cy="52" rx="30" ry="5" fill="rgba(0,0,0,0.18)"/>

      <!-- Main body (cargo box) - right face (dark) -->
      <polygon points="58,10 76,20 76,42 58,42" fill="${c.shadow}"/>
      <!-- Main body (cargo box) - top face -->
      <polygon points="20,4 58,4 76,20 38,20" fill="${c.roof}"/>
      <!-- Main body (cargo box) - front face -->
      <polygon points="20,4 38,20 38,42 20,42" fill="${c.body}"/>
      <!-- Front cab - right dark -->
      <polygon points="20,20 20,42 10,36 10,24" fill="${c.shadow}"/>
      <!-- Front cab - front face -->
      <polygon points="8,14 20,4 20,42 8,38" fill="${c.body}" opacity="0.9"/>
      <!-- Windshield -->
      <polygon points="10,16 20,8 20,22 10,26" fill="rgba(180,220,255,0.75)"/>
      <!-- Wheels -->
      <ellipse cx="16" cy="42" rx="6" ry="3.5" fill="#1f2937"/>
      <ellipse cx="16" cy="42" rx="3.5" ry="2" fill="#6b7280"/>
      <ellipse cx="58" cy="42" rx="6" ry="3.5" fill="#1f2937"/>
      <ellipse cx="58" cy="42" rx="3.5" ry="2" fill="#6b7280"/>
      <ellipse cx="72" cy="42" rx="6" ry="3.5" fill="#1f2937"/>
      <ellipse cx="72" cy="42" rx="3.5" ry="2" fill="#6b7280"/>
      <!-- Headlight -->
      <ellipse cx="8" cy="28" rx="2.5" ry="2" fill="#fef08a" opacity="0.9"/>
      <!-- Door line -->
      <line x1="12" y1="22" x2="12" y2="38" stroke="rgba(0,0,0,0.2)" stroke-width="1"/>
      <!-- Cargo lines -->
      <line x1="30" y1="20" x2="30" y2="42" stroke="rgba(0,0,0,0.12)" stroke-width="0.8"/>
      <line x1="44" y1="4" x2="44" y2="42" stroke="rgba(255,255,255,0.08)" stroke-width="0.8"/>
    </svg>`;

  return `
    <style>
      .trk-icon{display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.3))}
      @keyframes trk-pulse{0%,100%{transform:scale(1);opacity:.4}50%{transform:scale(1.5);opacity:.08}}
    </style>
    <div class="trk-icon">
      <div style="position:relative;width:44px;height:32px;">
        ${pulse}
        <div style="position:relative;z-index:2;">${truckSvg}</div>
      </div>
      <div style="background:rgba(15,23,42,0.85);color:#fff;font-size:9px;font-weight:700;padding:2px 6px;border-radius:4px;white-space:nowrap;letter-spacing:0.5px;box-shadow:0 1px 4px rgba(0,0,0,0.4);pointer-events:none;margin-top:-2px;">${shortName}</div>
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

      L.tileLayer("https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", {
        attribution: '&copy; <a href="https://maps.google.com" target="_blank">Google Maps</a>',
        maxZoom: 20,
        subdomains: ["mt0","mt1","mt2","mt3"],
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

// ── Helper: format DMS coordinates ───────────────────────────────────────────
function toDMS(lat: number, lng: number): string {
  const fmt = (val: number, pos: string, neg: string) => {
    const d = Math.abs(val);
    const deg = Math.floor(d);
    const minFull = (d - deg) * 60;
    const min = Math.floor(minFull);
    const sec = ((minFull - min) * 60).toFixed(2);
    return `${deg}°${String(min).padStart(2,"0")}'${sec}"${val >= 0 ? pos : neg}`;
  };
  return `${fmt(lat, "N", "S")},${fmt(lng, "E", "W")}`;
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
      html:        makeTruckHtml(v.status, v.name),
      iconSize:    [44, 56],
      iconAnchor:  [22, 32],
      popupAnchor: [0, -36],
    });

    // Status badge
    const statusBadge: Record<VehicleData["status"], string> = {
      moving:  `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#22c55e;margin-right:6px;flex-shrink:0;"></span><span style="color:#16a34a;font-weight:600;">Moving</span>`,
      idle:    `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#f59e0b;margin-right:6px;flex-shrink:0;"></span><span style="color:#d97706;font-weight:600;">Idling</span>`,
      stopped: `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#6b7280;margin-right:6px;flex-shrink:0;"></span><span style="color:#374151;font-weight:600;">Stopped</span>`,
      offline: `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#ef4444;margin-right:6px;flex-shrink:0;"></span><span style="color:#dc2626;font-weight:600;">Offline</span>`,
    };

    // Format coords DMS
    const dms = toDMS(v.lat, v.lng);
    const latDec = v.lat.toFixed(6);
    const lngDec = v.lng.toFixed(6);

    // Build Google Maps links
    const duration = v.statusStr ? v.statusStr.replace(/^(Moving|Idling|Parking|Offline|Stopped):\s*/i, "") : "";
    const googleMapsUrl = `https://www.google.com/maps?q=${v.lat},${v.lng}`;
    const googleMapsNav = `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}`;

    const popupHtml = `
      <div style="font-family:ui-sans-serif,system-ui,sans-serif;width:270px;font-size:12px;">
        <!-- Header -->
        <div style="padding:10px 12px 8px;border-bottom:1px solid #f1f5f9;">
          <div style="font-size:15px;font-weight:700;color:#0f172a;">${v.name}</div>
          <div style="font-size:10px;color:#94a3b8;margin-top:1px;">${v.imei}</div>
        </div>

        <!-- Status row -->
        <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:#f8fafc;border-bottom:1px solid #f1f5f9;">
          <div style="display:flex;align-items:center;">
            ${statusBadge[v.status]}
            <span style="color:#475569;font-size:11px;margin-left:2px;">(ACC: ${v.ignition ? "ON" : "OFF"})</span>
          </div>
          ${duration ? `<span style="color:#64748b;font-size:11px;font-weight:500;">${duration}</span>` : ""}
        </div>

        <!-- Address & Coords -->
        <div style="padding:10px 12px;border-bottom:1px solid #f1f5f9;">
          <div style="color:#94a3b8;font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">Address</div>
          <div style="color:#0f172a;font-weight:600;line-height:1.4;margin-bottom:8px;" id="addr-${v.imei}">
            Memuat alamat…
          </div>
          <!-- Google Maps buttons -->
          <div style="display:flex;gap:6px;margin-bottom:8px;">
            <a href="${googleMapsUrl}" target="_blank" rel="noopener noreferrer"
              style="display:inline-flex;align-items:center;gap:4px;padding:5px 10px;background:#2563eb;color:white;border-radius:6px;font-size:11px;font-weight:600;text-decoration:none;cursor:pointer;">
              🗺️ Buka Maps
            </a>
            <a href="${googleMapsNav}" target="_blank" rel="noopener noreferrer"
              style="display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border:1.5px solid #2563eb;color:#2563eb;border-radius:6px;font-size:11px;font-weight:600;text-decoration:none;cursor:pointer;">
              ➡️ Navigasi
            </a>
          </div>
          <div style="color:#94a3b8;font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">Coordinates</div>
          <div style="color:#1e40af;font-weight:600;font-size:11px;">${dms}</div>
          <div style="color:#64748b;font-size:10px;margin-top:1px;">${latDec}, ${lngDec}</div>
        </div>

        <!-- Device info -->
        <div style="padding:10px 12px;border-bottom:1px solid #f1f5f9;">
          <div style="color:#94a3b8;font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;">Device</div>
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="color:#64748b;padding:2px 0;font-size:11px;">Device type</td>
              <td style="color:#0f172a;font-weight:600;text-align:right;font-size:11px;">${v.mcType ?? "—"}</td>
            </tr>
            <tr>
              <td style="color:#64748b;padding:2px 0;font-size:11px;">Last online</td>
              <td style="color:#0f172a;font-weight:600;text-align:right;font-size:11px;">${new Date(v.lastUpdate).toLocaleString("id-ID")}</td>
            </tr>
            <tr>
              <td style="color:#64748b;padding:2px 0;font-size:11px;">GPS Signal</td>
              <td style="color:#16a34a;font-weight:600;text-align:right;font-size:11px;">GPS</td>
            </tr>
          </table>
        </div>

        <!-- Today's Activity -->
        <div style="padding:10px 12px;">
          <div style="color:#94a3b8;font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;">Today's Activity</div>
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="color:#64748b;padding:2px 0;font-size:11px;">Today's mileage</td>
              <td style="color:#0f172a;font-weight:600;text-align:right;font-size:11px;">${v.mileage !== undefined && v.mileage > 0 ? v.mileage.toFixed(2) + " km" : "N/A"}</td>
            </tr>
            <tr>
              <td style="color:#64748b;padding:2px 0;font-size:11px;">Speed</td>
              <td style="color:#0f172a;font-weight:600;text-align:right;font-size:11px;">${v.speed > 0 ? v.speed + " km/h" : "0 km/h"}</td>
            </tr>
          </table>
        </div>
      </div>`;

    L.marker([v.lat, v.lng], { icon, zIndexOffset: v.status === "moving" ? 500 : 0 })
      .bindPopup(popupHtml, {
        maxWidth: 290,
        minWidth: 270,
        className: "trk-popup",
      })
      .on("click", () => onSelect(v))
      .on("popupopen", () => {
        // Fetch address from Nominatim after popup opens
        const addrEl = document.getElementById(`addr-${v.imei}`);
        if (!addrEl) return;
        fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${v.lat}&lon=${v.lng}&format=json&accept-language=id`,
          { headers: { "Accept-Language": "id" } }
        )
          .then(r => r.json())
          .then((data: { display_name?: string }) => {
            if (addrEl && data?.display_name) addrEl.textContent = data.display_name;
          })
          .catch(() => {
            if (addrEl) addrEl.textContent = "Alamat tidak tersedia";
          });
      })
      .addTo(map);
  });
}
