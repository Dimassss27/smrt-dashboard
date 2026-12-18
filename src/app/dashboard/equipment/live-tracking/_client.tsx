"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import {
  MapPin, RefreshCw, Wifi, WifiOff, Upload, ChevronDown,
  Truck, Clock, Gauge, Navigation, Search, X, Info,
  AlertCircle, CheckCircle, Circle,
} from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

export interface VehicleData {
  imei: string;
  name: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  status: "moving" | "stopped" | "offline" | "idle";
  lastUpdate: string;
  address?: string;
  driverName?: string;
  mileage?: number;
  fuel?: number;
  ignition?: boolean;
  alarm?: string;
  statusStr?: string;   // raw string dari TrackSolid e.g. "7km/h", "Idling: 4min"
  mcType?: string;      // device model e.g. "WeTrack2 4G"
  orgName?: string;     // group name
}

// ── Map component (dynamic — Leaflet needs browser) ──────────────────────────

const TrackingMap = dynamic(() => import("./_map"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full bg-gray-50">
      <div className="w-8 h-8 border-2 border-[#1a3353] border-t-transparent rounded-full animate-spin mx-auto" />
    </div>
  ),
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function statusColor(status: VehicleData["status"]): string {
  switch (status) {
    case "moving":  return "bg-green-500";
    case "stopped": return "bg-gray-400";
    case "offline": return "bg-red-500";
    case "idle":    return "bg-yellow-400";
  }
}

function statusLabel(status: VehicleData["status"]): string {
  switch (status) {
    case "moving":  return "Bergerak";
    case "stopped": return "Berhenti";
    case "offline": return "Offline";
    case "idle":    return "Idle";
  }
}

function relativeTime(isoStr: string): string {
  const diff = Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000);
  if (diff < 60)   return `${diff}d lalu`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}j lalu`;
  return `${Math.floor(diff / 86400)}h lalu`;
}

// ── Real data dari TrackSolid (22 kendaraan) ─────────────────────────────────
// Data ini diupdate dengan paste JSON dari DevTools TrackSolid

const TRACKSOLID_DATA = {"ok":true,"data":[{"imei":"869066065363435","deviceName":"B9206SEJ foton","lat":-6.11077,"lng":106.936702,"status":"MOVE","staticType":null,"speed":"7","direction":"257","gpsTime":"2026-12-17 10:41:52","hbTime":"2026-12-17 10:42:13","statusStr":"7km/h","acc":"1","mcTypeAlias":"WeTrack2 4G","orgName":"Default Group","distance":0.0},{"imei":"869066065364128","deviceName":"B9207SEJ foton","lat":-6.110921,"lng":106.935956,"status":"MOVE","staticType":null,"speed":"9","direction":"254","gpsTime":"2026-12-17 10:41:10","hbTime":"2026-12-17 10:41:47","statusStr":"9km/h","acc":"1","mcTypeAlias":"VL110C","orgName":"Default Group","distance":0.0},{"imei":"869066065357262","deviceName":"B9110UIY","lat":-6.380284,"lng":107.185236,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"178","gpsTime":"2026-12-17 10:38:31","hbTime":"2026-12-17 10:41:33","statusStr":"Idling: 4min","acc":"1","mcTypeAlias":"VL110C","orgName":"Default Group","distance":0.0},{"imei":"869066065353485","deviceName":"B9287TEK","lat":-6.242144,"lng":106.564569,"status":"OFFLINE","staticType":null,"speed":null,"direction":"7","gpsTime":"2026-09-17 07:09:30","hbTime":"2026-09-17 08:39:50","statusStr":"Offline: 91day 2hr 2min","acc":"1","mcTypeAlias":"VL110C","orgName":"Default Group","distance":0.0},{"imei":"869066065364466","deviceName":"H9608OF","lat":-6.117375,"lng":106.943707,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"6","gpsTime":"2026-12-17 10:37:10","hbTime":"2026-12-17 10:41:44","statusStr":"Idling: 1min","acc":"1","mcTypeAlias":"VL110C","orgName":"Default Group","distance":0.0},{"imei":"869066065364029","deviceName":"E9209YB","lat":-6.379722,"lng":107.18504,"status":"OFFLINE","staticType":null,"speed":null,"direction":"178","gpsTime":"2026-09-22 17:03:32","hbTime":"2026-09-22 17:33:16","statusStr":"Offline: 85day 17hr 9min","acc":"0","mcTypeAlias":"WeTrack2 4G","orgName":"Default Group","distance":0.0},{"imei":"869066065369804","deviceName":"E9296YB","lat":-6.37948,"lng":107.184978,"status":"OFFLINE","staticType":null,"speed":null,"direction":"352","gpsTime":"2026-11-25 14:28:37","hbTime":"2026-11-25 18:30:24","statusStr":"Offline: 21day 16hr 12min","acc":"0","mcTypeAlias":"WeTrack2 4G","orgName":"Default Group","distance":0.0},{"imei":"869731058574716","deviceName":"B9529KIO","lat":-6.101427,"lng":106.894436,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"1","gpsTime":"2026-12-17 10:42:21","hbTime":"2026-12-17 10:41:43","statusStr":"Idling: 1min","acc":"1","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":12.82},{"imei":"869731058577792","deviceName":"B9351XQ","lat":-6.118525,"lng":106.942302,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"22","gpsTime":"2026-12-17 10:11:50","hbTime":"2026-12-17 10:42:28","statusStr":"Parking: 30min","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":20.48},{"imei":"869731058578261","deviceName":"B9286TEK","lat":-6.119497,"lng":106.942373,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"12","gpsTime":"2026-12-17 10:42:02","hbTime":"2026-12-17 10:41:58","statusStr":"Idling: 1min","acc":"1","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":25.55},{"imei":"869731058572314","deviceName":"B9334SEH","lat":-6.118633,"lng":106.942302,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"189","gpsTime":"2026-12-17 09:17:45","hbTime":"2026-12-17 10:39:36","statusStr":"Parking: 1hr+","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":23.55},{"imei":"869731058580093","deviceName":"B9052TEI","lat":-6.118442,"lng":106.94232,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"193","gpsTime":"2026-12-17 10:06:02","hbTime":"2026-12-17 10:39:44","statusStr":"Parking: 36min","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":28.5},{"imei":"869731058581448","deviceName":"B9285TEK","lat":-6.118257,"lng":106.942409,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"175","gpsTime":"2026-12-16 22:02:04","hbTime":"2026-12-17 10:42:09","statusStr":"Parking: 12hr+","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":23.06},{"imei":"869731058580085","deviceName":"B9304TEK","lat":-6.11883,"lng":106.942338,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"350","gpsTime":"2026-12-17 08:47:24","hbTime":"2026-12-17 10:39:51","statusStr":"Parking: 1hr+","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":24.97},{"imei":"869731058573122","deviceName":"B9331SEH","lat":-6.116143,"lng":106.944204,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"94","gpsTime":"2026-12-17 10:42:20","hbTime":"2026-12-17 10:40:52","statusStr":"Parking: 1min","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":26.17},{"imei":"869731058572603","deviceName":"B9330SEH","lat":-6.380022,"lng":107.185733,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"264","gpsTime":"2026-12-17 10:42:16","hbTime":"2026-12-17 10:40:25","statusStr":"Idling: 1min","acc":"1","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":24.4},{"imei":"869731058570987","deviceName":"B9329SEH","lat":-6.380223,"lng":107.185298,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"93","gpsTime":"2026-12-17 10:42:22","hbTime":"2026-12-17 10:41:56","statusStr":"Idling: 1min","acc":"1","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":12.82},{"imei":"869731058575317","deviceName":"B9818TEH","lat":-6.118313,"lng":106.942302,"status":"OFFLINE","staticType":null,"speed":null,"direction":"0","gpsTime":"2026-12-16 11:48:23","hbTime":"2026-12-16 16:17:01","statusStr":"Offline: 18hr 25min","acc":"0","mcTypeAlias":"WETRACK2","orgName":"Default Group","distance":20.9},{"imei":"860465043323041","deviceName":"BK8042HB lohan","lat":-6.119161,"lng":106.942301,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"3","gpsTime":"2026-12-17 01:38:20","hbTime":"2026-12-17 10:40:28","statusStr":"Parking: 9hr+","acc":"0","mcTypeAlias":"WeTrack2 4G","orgName":"Default Group","distance":0.0},{"imei":"869731057551756","deviceName":"B9917UEH","lat":-6.110323,"lng":106.939324,"status":"MOVE","staticType":null,"speed":"7","direction":"272","gpsTime":"2026-12-17 10:42:26","hbTime":"2026-12-17 10:42:19","statusStr":"7km/h","acc":"1","mcTypeAlias":"WeTrack2 4G","orgName":"Default Group","distance":74.48},{"imei":"358735070281059","deviceName":"B9381TEH","lat":-6.118497,"lng":106.942311,"status":"STATIC","staticType":"IDLING","speed":null,"direction":"188","gpsTime":"2026-12-17 09:45:05","hbTime":"2026-12-17 10:40:17","statusStr":"Idling: 57min","acc":"1","mcTypeAlias":"ET200","orgName":"Default Group","distance":0.0},{"imei":"358899056345062","deviceName":"B9681BEH","lat":-6.116313,"lng":106.944222,"status":"STATIC","staticType":"PARKING","speed":null,"direction":"354","gpsTime":"2026-12-17 10:41:45","hbTime":"2026-12-17 10:41:35","statusStr":"Parking: 1min","acc":"0","mcTypeAlias":"ET200","orgName":"Default Group","distance":0.0}],"code":0};

// ── JSON Paste Parser ─────────────────────────────────────────────────────────
// Parsing format respons TrackSolid Pro dari DevTools

function parseTrackSolidResponse(raw: unknown): VehicleData[] {
  if (!raw || typeof raw !== "object") return [];

  let items: unknown[] = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else {
    const r = raw as Record<string, unknown>;
    const data = r.data;
    if (Array.isArray(data)) {
      items = data;
    } else if (data && typeof data === "object") {
      const inner = (data as Record<string, unknown>).data;
      if (Array.isArray(inner)) items = inner;
      else items = [data];
    }
  }

  const result: VehicleData[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const v = item as Record<string, unknown>;

    // Lat/lng — must be numbers, skip only if truly missing
    const lat = typeof v.lat === "number" ? v.lat : Number(v.lat ?? v.latitude ?? "");
    const lng = typeof v.lng === "number" ? v.lng : Number(v.lng ?? v.lon ?? v.longitude ?? "");
    if (Number.isNaN(lat) || Number.isNaN(lng) || (lat === 0 && lng === 0)) continue;

    // Status — MOVE / STATIC / OFFLINE
    const rawStatus  = String(v.status ?? "").toUpperCase();
    const staticType = String(v.staticType ?? "").toUpperCase();
    let status: VehicleData["status"];
    if      (rawStatus === "MOVE")                     status = "moving";
    else if (rawStatus === "OFFLINE")                  status = "offline";
    else if (staticType === "IDLING")                  status = "idle";
    else                                               status = "stopped"; // PARKING / unknown STATIC

    // GPS time
    const rawDate = String(v.gpsTime ?? v.hbTime ?? v.positionTime ?? new Date().toISOString());
    const lastUpdate = rawDate.includes("T") ? rawDate : rawDate.replace(" ", "T");

    // Speed — string "7" or null
    const speed = (v.speed !== null && v.speed !== undefined && v.speed !== "")
      ? Number(v.speed) : 0;

    result.push({
      imei:       String(v.imei ?? ""),
      name:       String(v.deviceName ?? v.name ?? v.imei ?? "Unknown").trim(),
      lat, lng,
      speed,
      heading:    Number(v.direction ?? v.heading ?? 0),
      status,
      lastUpdate,
      address:    typeof v.address    === "string" ? v.address    : "",
      driverName: typeof v.driverName === "string" ? v.driverName : "",
      mileage:    typeof v.distance   === "number" ? v.distance   : undefined,
      ignition:   v.acc === "1" || v.acc === 1 || v.accFlag === "1",
      statusStr:  typeof v.statusStr  === "string" ? v.statusStr  : undefined,
      mcType:     typeof v.mcTypeAlias === "string" ? v.mcTypeAlias : typeof v.mcType === "string" ? v.mcType : undefined,
      orgName:    typeof v.orgName    === "string" ? v.orgName    : undefined,
    });
  }
  return result;
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function LiveTrackingClient() {
  const [vehicles, setVehicles] = useState<VehicleData[]>(() => parseTrackSolidResponse(TRACKSOLID_DATA));
  const [selected, setSelected] = useState<VehicleData | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<VehicleData["status"] | "all">("all");
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  // Read autoRefresh from localStorage so it persists across logout/login
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("liveTracking.autoRefresh") === "true";
  });
  const [isLive, setIsLive] = useState(true);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState("");
  const [usingRealData, setUsingRealData] = useState(true);
  const autoRefreshRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Persist autoRefresh preference to localStorage whenever it changes
  const handleSetAutoRefresh = useCallback((val: boolean) => {
    setAutoRefresh(val);
    localStorage.setItem("liveTracking.autoRefresh", String(val));
  }, []);

  // Filter vehicles
  const filtered = vehicles.filter(v => {
    const matchSearch = !search ||
      v.name.toLowerCase().includes(search.toLowerCase()) ||
      v.imei.toLowerCase().includes(search.toLowerCase()) ||
      (v.driverName ?? "").toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all" || v.status === statusFilter;
    return matchSearch && matchStatus;
  });

  // Stats
  const stats = {
    total:   vehicles.length,
    moving:  vehicles.filter(v => v.status === "moving").length,
    stopped: vehicles.filter(v => v.status === "stopped").length,
    idle:    vehicles.filter(v => v.status === "idle").length,
    offline: vehicles.filter(v => v.status === "offline").length,
  };

  // Auto refresh toggle
  useEffect(() => {
    if (autoRefreshRef.current) clearInterval(autoRefreshRef.current);
    if (autoRefresh && isLive) {
      autoRefreshRef.current = setInterval(() => {
        setLastRefresh(new Date());
        // TODO: re-fetch from server when API ready
      }, 30000);
    }
    return () => { if (autoRefreshRef.current) clearInterval(autoRefreshRef.current); };
  }, [autoRefresh, isLive]);

  // Handle paste JSON from DevTools / TrackSolid
  const handlePasteImport = useCallback(() => {
    setPasteError("");
    try {
      const parsed = JSON.parse(pasteText);
      const data = parseTrackSolidResponse(parsed);
      if (data.length === 0) {
        setPasteError("Tidak ada data kendaraan yang bisa diparse. Pastikan format JSON benar.");
        return;
      }
      setVehicles(data);
      setUsingRealData(true);
      setIsLive(true);
      setLastRefresh(new Date());
      setShowPaste(false);
      setPasteText("");
    } catch {
      setPasteError("JSON tidak valid. Paste response dari Network tab DevTools.");
    }
  }, [pasteText]);

  const handleManualRefresh = useCallback(() => {
    setLastRefresh(new Date());
    if (!usingRealData) {
      // Simulasi update posisi untuk data sample
      setVehicles(prev => prev.map(v => ({
        ...v,
        lat: v.status === "moving" ? v.lat + (Math.random() - 0.5) * 0.001 : v.lat,
        lng: v.status === "moving" ? v.lng + (Math.random() - 0.5) * 0.001 : v.lng,
        speed: v.status === "moving" ? Math.floor(20 + Math.random() * 60) : 0,
        lastUpdate: new Date().toISOString(),
      })));
    }
  }, [usingRealData]);

  return (
    <div className="flex flex-col h-full bg-gray-50">

      {/* ── Header bar ── */}
      <div className="flex flex-wrap items-center gap-3 px-5 py-3 bg-white border-b border-gray-200">
        {/* Stats */}
        <div className="flex gap-3 flex-1 min-w-0">
          <StatBadge color="bg-green-500"  label="Bergerak" count={stats.moving} />
          <StatBadge color="bg-yellow-400" label="Idle"     count={stats.idle} />
          <StatBadge color="bg-gray-400"   label="Berhenti" count={stats.stopped} />
          <StatBadge color="bg-red-500"    label="Offline"  count={stats.offline} />
          <span className="hidden sm:flex items-center text-xs text-gray-400 ml-1">
            / {stats.total} unit
          </span>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2">
          {/* Live indicator */}
          <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium
            ${isLive ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isLive ? "bg-green-500 animate-pulse" : "bg-gray-400"}`} />
            {isLive ? "Live" : "Sample"}
          </div>

          {/* Auto refresh */}
          <button
            onClick={() => handleSetAutoRefresh(!autoRefresh)}
            title={autoRefresh ? "Auto-refresh aktif (30d)" : "Auto-refresh mati"}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors
              ${autoRefresh
                ? "bg-[#1a3353] text-white"
                : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}
          >
            <Wifi size={13} />
            <span className="hidden sm:inline">{autoRefresh ? "Auto" : "Manual"}</span>
          </button>

          {/* Manual refresh */}
          <button
            onClick={handleManualRefresh}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-medium transition-colors"
          >
            <RefreshCw size={13} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {/* Import data */}
          <button
            onClick={() => setShowPaste(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a3353] text-white text-xs font-medium hover:bg-[#243d5c] transition-colors"
          >
            <Upload size={13} />
            <span>Update Data</span>
          </button>
        </div>
      </div>

      {/* ── Main content ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* ── Vehicle list / Detail sidebar ── */}
        <div className="w-72 flex-shrink-0 bg-white border-r border-gray-200 flex flex-col overflow-hidden">
          {selected ? (
            /* ── Detail panel ── */
            <VehicleDetailPanel vehicle={selected} onClose={() => setSelected(null)} />
          ) : (
            <>
              {/* Search + filter */}
              <div className="p-3 border-b border-gray-100 space-y-2">
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-2.5 text-gray-400" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Cari plat / IMEI / driver…"
                    className="w-full pl-8 pr-8 py-2 text-xs rounded-md border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  {search && (
                    <button onClick={() => setSearch("")} className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600">
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="flex gap-1 flex-wrap">
                  {(["all","moving","idle","stopped","offline"] as const).map(s => (
                    <button
                      key={s}
                      onClick={() => setStatusFilter(s)}
                      className={`px-2 py-0.5 rounded-full text-xs font-medium transition-colors
                        ${statusFilter === s
                          ? "bg-[#1a3353] text-white"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
                    >
                      {s === "all" ? "Semua" : statusLabel(s)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vehicle list */}
              <div className="flex-1 overflow-y-auto">
                {filtered.length === 0 ? (
                  <div className="p-4 text-center text-xs text-gray-400 mt-6">
                    <Truck size={28} className="mx-auto mb-2 opacity-30" />
                    Tidak ada kendaraan ditemukan
                  </div>
                ) : (
                  filtered.map(v => (
                    <VehicleRow
                      key={v.imei}
                      vehicle={v}
                      selected={false}
                      onClick={() => setSelected(v)}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Map ── */}
        <div className="flex-1 relative min-h-0 overflow-hidden">
          <TrackingMap
            vehicles={filtered}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
      </div>

      {/* ── Paste JSON Modal ── */}
      {showPaste && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl">
            <div className="flex items-center justify-between p-4 border-b border-gray-100">
              <div>
                <h2 className="font-semibold text-[#1a3353] text-sm">Update Data TrackSolid</h2>
                <p className="text-xs text-gray-500 mt-0.5">Paste JSON response terbaru dari Network tab DevTools</p>
              </div>
              <button onClick={() => { setShowPaste(false); setPasteError(""); }} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {/* Instructions */}
              <div className="bg-blue-50 rounded-lg p-3 text-xs text-blue-800 space-y-1.5">
                <p className="font-medium">Cara mendapatkan data:</p>
                <ol className="list-decimal list-inside space-y-1 text-blue-700">
                  <li>Buka <strong>tracksolidpro.com</strong> di browser</li>
                  <li>Tekan <strong>F12</strong> → tab <strong>Network</strong></li>
                  <li>Cari request <code className="bg-blue-100 px-1 rounded">queryEquipment</code> atau <code className="bg-blue-100 px-1 rounded">device.location</code></li>
                  <li>Klik request → tab <strong>Response</strong></li>
                  <li>Copy semua teks response → paste di bawah</li>
                </ol>
              </div>

              <textarea
                value={pasteText}
                onChange={e => { setPasteText(e.target.value); setPasteError(""); }}
                placeholder={'{\n  "code": 0,\n  "data": {\n    "data": [...]\n  }\n}'}
                className="w-full h-52 font-mono text-xs p-3 rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-100 resize-none bg-gray-50"
              />

              {pasteError && (
                <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 rounded-lg p-2.5">
                  <AlertCircle size={14} className="flex-shrink-0" />
                  {pasteError}
                </div>
              )}
            </div>

            <div className="flex gap-2 justify-end p-4 border-t border-gray-100">
              <button
                onClick={() => { setShowPaste(false); setPasteError(""); setPasteText(""); }}
                className="px-4 py-2 text-xs rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
              >
                Batal
              </button>
              <button
                onClick={handlePasteImport}
                disabled={!pasteText.trim()}
                className="px-4 py-2 text-xs rounded-lg bg-[#1a3353] text-white font-medium hover:bg-[#243d5c] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Update {vehicles.length} → Baru
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatBadge({ color, label, count }: { color: string; label: string; count: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`} />
      <span className="text-xs text-gray-600 font-medium">{count}</span>
      <span className="text-xs text-gray-400 hidden sm:inline">{label}</span>
    </div>
  );
}

function VehicleRow({ vehicle: v, selected, onClick }: {
  vehicle: VehicleData;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-3 py-2.5 border-b border-gray-50 transition-colors hover:bg-blue-50
        ${selected ? "bg-blue-50 border-l-2 border-l-[#1a3353]" : ""}`}
    >
      <div className="flex items-start gap-2.5">
        {/* Status dot */}
        <div className="mt-0.5 flex-shrink-0">
          <span className={`inline-block w-2.5 h-2.5 rounded-full ${statusColor(v.status)} ${v.status === "moving" ? "animate-pulse" : ""}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-semibold text-[#1a3353] truncate">{v.name}</span>
            <span className="text-[10px] text-gray-400 flex-shrink-0">{relativeTime(v.lastUpdate)}</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className={`text-[10px] font-medium px-1.5 py-0 rounded-full
              ${v.status === "moving"  ? "bg-green-100 text-green-700" : ""}
              ${v.status === "stopped" ? "bg-gray-100 text-gray-600" : ""}
              ${v.status === "idle"    ? "bg-yellow-100 text-yellow-700" : ""}
              ${v.status === "offline" ? "bg-red-100 text-red-600" : ""}
            `}>{statusLabel(v.status)}</span>
            {v.status === "moving" && (
              <span className="text-[10px] text-gray-500 flex items-center gap-0.5">
                <Gauge size={9} />{v.speed} km/j
              </span>
            )}
          </div>
          {v.address && (
            <p className="text-[10px] text-gray-400 truncate mt-0.5">{v.address}</p>
          )}
        </div>
      </div>
    </button>
  );
}

// ── VehicleDetailPanel — sidebar detail lengkap gaya TrackSolid ──────────────
function toDMS(lat: number, lng: number): string {
  const fmt = (val: number, pos: string, neg: string) => {
    const d = Math.abs(val);
    const deg = Math.floor(d);
    const minFull = (d - deg) * 60;
    const min = Math.floor(minFull);
    const sec = ((minFull - min) * 60).toFixed(2);
    return `${deg}°${String(min).padStart(2, "0")}'${sec}"${val >= 0 ? pos : neg}`;
  };
  return `${fmt(lat, "N", "S")},${fmt(lng, "E", "W")}`;
}

function VehicleDetailPanel({ vehicle: v, onClose }: { vehicle: VehicleData; onClose: () => void }) {
  const [address, setAddress] = useState<string>(v.address ?? "");
  const [loadingAddr, setLoadingAddr] = useState(false);

  // Reverse geocode via Nominatim on mount
  useEffect(() => {
    if (address) return; // already have address
    setLoadingAddr(true);
    fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${v.lat}&lon=${v.lng}&format=json&accept-language=id`,
      { headers: { "Accept-Language": "id" } }
    )
      .then(r => r.json())
      .then((data: { display_name?: string }) => {
        if (data?.display_name) setAddress(data.display_name);
      })
      .catch(() => {/* silent fail */})
      .finally(() => setLoadingAddr(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.imei]);

  const statusConfig = {
    moving:  { dot: "bg-green-500", text: "text-green-700", bg: "bg-green-50",  label: "Moving"  },
    idle:    { dot: "bg-amber-400", text: "text-amber-700", bg: "bg-amber-50",  label: "Idling"  },
    stopped: { dot: "bg-gray-400",  text: "text-gray-600",  bg: "bg-gray-50",   label: "Stopped" },
    offline: { dot: "bg-red-500",   text: "text-red-600",   bg: "bg-red-50",    label: "Offline" },
  }[v.status];

  const duration = v.statusStr?.replace(/^(Moving|Idling|Parking|Offline|Stopped):\s*/i, "") ?? "";
  const dms = toDMS(v.lat, v.lng);

  // Google Maps links
  const googleMapsUrl  = `https://www.google.com/maps?q=${v.lat},${v.lng}`;
  const googleMapsNav  = `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}`;

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* Header */}
      <div className="flex items-start justify-between px-4 py-3 border-b border-gray-100">
        <div>
          <div className="font-bold text-[#0f172a] text-sm">{v.name}</div>
          <div className="text-[10px] text-gray-400 mt-0.5">{v.imei}</div>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 mt-0.5 flex-shrink-0">
          <X size={16} />
        </button>
      </div>

      {/* Status badge */}
      <div className={`flex items-center justify-between px-4 py-2.5 ${statusConfig.bg} border-b border-gray-100`}>
        <div className="flex items-center gap-2">
          <span className={`w-3 h-3 rounded-full flex-shrink-0 ${statusConfig.dot} ${v.status === "moving" ? "animate-pulse" : ""}`} />
          <span className={`text-xs font-semibold ${statusConfig.text}`}>
            {statusConfig.label}
            <span className="text-gray-500 font-normal ml-1">(ACC: {v.ignition ? "ON" : "OFF"})</span>
          </span>
        </div>
        {duration && <span className="text-xs text-gray-500 font-medium">{duration}</span>}
      </div>

      {/* Address & Coordinates */}
      <div className="px-4 py-3 border-b border-gray-100">
        <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1.5">Address</div>

        {loadingAddr ? (
          <div className="flex items-center gap-1.5 text-xs text-gray-400">
            <div className="w-3 h-3 border border-gray-300 border-t-blue-400 rounded-full animate-spin" />
            Mengambil alamat…
          </div>
        ) : address ? (
          <div className="text-xs font-semibold text-[#0f172a] leading-5">{address}</div>
        ) : (
          <div className="text-xs text-gray-400 italic">Alamat tidak tersedia</div>
        )}

        {/* Google Maps buttons */}
        <div className="flex gap-2 mt-2.5">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-600 text-white text-[10px] font-semibold hover:bg-blue-700 transition-colors"
          >
            <MapPin size={11} />
            Buka di Maps
          </a>
          <a
            href={googleMapsNav}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-blue-200 text-blue-600 text-[10px] font-semibold hover:bg-blue-50 transition-colors"
          >
            <Navigation size={11} />
            Navigasi
          </a>
        </div>

        <div className="mt-3">
          <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">Coordinates</div>
          <div className="text-xs font-bold text-blue-700">{dms}</div>
          <div className="text-[10px] text-gray-500 mt-0.5">{v.lat.toFixed(6)}, {v.lng.toFixed(6)}</div>
        </div>
      </div>

      {/* Device info */}
      <div className="px-4 py-3 border-b border-gray-100">
        <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-2">Device</div>
        <table className="w-full">
          <tbody>
            <DetailRow label="Device type"  value={v.mcType ?? "—"} />
            <DetailRow label="GNSS"         value="GPS" bold />
            <DetailRow label="GPS Signal"   value="Strong" bold green />
            <DetailRow label="Last online"  value={new Date(v.lastUpdate).toLocaleString("id-ID")} bold />
            {v.heading !== undefined && (
              <DetailRow label="Direction" value={`${v.heading}°`} bold />
            )}
          </tbody>
        </table>
      </div>

      {/* Today's Activity */}
      <div className="px-4 py-3">
        <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-2">Today{"'"}s Activity</div>
        <table className="w-full">
          <tbody>
            <DetailRow
              label="Today's mileage"
              value={v.mileage !== undefined && v.mileage > 0 ? `${v.mileage.toFixed(2)} km` : "N/A"}
              bold
            />
            <DetailRow
              label="Speed"
              value={v.speed > 0 ? `${v.speed} km/h` : "0 km/h"}
              bold
            />
            <DetailRow
              label="Remaining fuel"
              value={v.fuel !== undefined ? `${v.fuel}%` : "N/A"}
            />
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DetailRow({ label, value, bold, green }: { label: string; value: string; bold?: boolean; green?: boolean }) {
  return (
    <tr>
      <td className="py-1 text-[11px] text-gray-500">{label}</td>
      <td className={`py-1 text-[11px] text-right font-${bold ? "semibold" : "normal"} ${green ? "text-green-600" : "text-[#0f172a]"}`}>
        {value}
      </td>
    </tr>
  );
}

function VehicleDetail({ vehicle: v, onClose }: { vehicle: VehicleData; onClose: () => void }) {
  return (
    <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-3">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${statusColor(v.status)} ${v.status === "moving" ? "animate-pulse" : ""}`} />
          <span className="font-semibold text-[#1a3353] text-sm">{v.name}</span>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 flex-shrink-0">
          <X size={15} />
        </button>
      </div>
      <div className="text-xs text-gray-500">IMEI: {v.imei} · {v.lat.toFixed(5)}, {v.lng.toFixed(5)}</div>
    </div>
  );
}
