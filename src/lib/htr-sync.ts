import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CARRIERS, CONTAINER_TYPES, type ContainerCounts } from "@/types";

const HTR_API_URL = "http://jkt.smartidlogistics.com/Api/api/TCntrTask/CntrTaskWithTotalQuery";
const ZERO: ContainerCounts = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };
const IN_FIELDS = ["inImport", "inOB", "inOnHire"] as const;
const OUT_FIELDS = ["outExport", "outRepo", "outFreeUse", "outOffHire"] as const;
type MovementField = (typeof IN_FIELDS)[number] | (typeof OUT_FIELDS)[number];
type Direction = "in" | "out";

type HtrRow = {
  CarrierCode?: unknown;
  CntrOwerCode?: unknown;
  CntrSize?: unknown;
  CntrType?: unknown;
  GetInReason?: unknown;
  GetInReasonValue?: unknown;
  GetInDate?: unknown;
  GetOutReason?: unknown;
  GetOutReasonValue?: unknown;
  GetOutDate?: unknown;
};

type SyncItem = {
  date: string;
  carrier: string;
  directions: Direction[];
  counts: Record<MovementField, ContainerCounts>;
};

function closingStock(record: {
  openingStock: unknown;
  inImport: unknown;
  inOB: unknown;
  inOnHire: unknown;
  outExport: unknown;
  outRepo: unknown;
  outFreeUse: unknown;
  outOffHire: unknown;
}): ContainerCounts {
  const stock = { ...ZERO };
  const opening = record.openingStock as Partial<ContainerCounts>;
  for (const type of CONTAINER_TYPES) {
    if (typeof opening[type] === "number") stock[type] = opening[type];
  }
  for (const field of IN_FIELDS) {
    const counts = record[field] as Partial<ContainerCounts>;
    for (const type of CONTAINER_TYPES) if (typeof counts[type] === "number") stock[type] += counts[type];
  }
  for (const field of OUT_FIELDS) {
    const counts = record[field] as Partial<ContainerCounts>;
    for (const type of CONTAINER_TYPES) if (typeof counts[type] === "number") stock[type] -= counts[type];
  }
  return stock;
}

const carrierMap: Record<string, string> = {
  SIT: "SITC", "CMA CGM": "CMA", ASL: "ASL", SNG: "SNG", SLL: "SAFETRANS",
  LXPI: "LX", LKA: "LKA", TCLC: "TCLC", HGL: "HGL", INF: "INF", WINFAST: "WINFAST",
  SLA: "SLA", UFC: "UFC", "SITC COWIN": "SITC COWIN", "WIN-F": "WINFAST", MAP: "MAP", MTL: "MAP", BSL: "BSL",
  QINGDAO: "QINGDAO HLT", HLT: "QINGDAO HLT", YSD: "YASUDA", YASUDA: "YASUDA", SQIL: "SQIL", JCCL: "JCCL", MTSN: "MTSN",
  VSB: "VSB", "VSB&": "VSB", "VSB&B": "VSB", HGCL: "HGCL", WHL: "WHL", FCL: "FCL", ICON: "ICON", VAST: "VAST",
  LX: "LX", MUSKAN: "MUSKAN", MAXON: "MAXON", MXN: "MAXON", CARU: "CARU", FDL: "FDL", OZTL: "OZTL",
  TSLINE: "TSLINE", HKML: "HKML", SEALEAD: "SEALEAD", MOHILL: "MHL", CAI: "CAI",
  TIL: "TIL", TGL: "TGL", NOBEL: "NOBEL", MWN: "MWN", KCA: "KCA", "KCA-S": "KCA", "KCA-V": "KCA", "KCA-A": "KCA", DHC: "DHC", SLG: "SLG", CULINES: "CULINES",
  SGMW: "SGMW", EW: "EW", APL: "APL", CUL: "CULINES",
};

const sizeMap: Record<string, keyof ContainerCounts> = {
  // 20'
  "20GP": "20", "20RF": "20", "20OT": "20", "20FR": "20",
  "20HC": "20", "20HQ": "20", "20DV": "20", "20SH": "20",
  // 40' GP
  "40GP": "40GP", "40DV": "40GP", "40ST": "40GP",
  // 40' HC
  "40HC": "40HC", "40HQ": "40HC", "400H": "40HC",
  // 40' HR/FR/OT
  "40HR": "40HR", "40FR": "40HR", "40FH": "40HR", "40OT": "40HR", "40OH": "40HR",
  "40RF": "40HR", "40RH": "40HR",
  // 45'
  "45HC": "45", "45GP": "45", "45HQ": "45",
};

const activityMap: Record<string, MovementField> = {
  // IN — Import
  IM: "inImport", IMPORT: "inImport", IMP: "inImport",
  // IN — OB (Overland / Backload)
  OB: "inOB", RPI: "inOB", REPOIN: "inOB",
  // IN — On Hire
  ON: "inOnHire", OH: "inOnHire", ONHIRE: "inOnHire",
  // IN — CE (Container Entry / Gate-in dari luar depot)
  CE: "inImport", CEIN: "inImport", GATEIN: "inImport",
  // OUT — Export
  EX: "outExport", EXP: "outExport", EXPORT: "outExport",
  // OUT — Repo
  REPO: "outRepo", RE: "outRepo", RPO: "outRepo",
  // OUT — Free Use / Sub-lease
  FU: "outFreeUse", FREEUSE: "outFreeUse", FREE: "outFreeUse",
  FRE: "outFreeUse", SL: "outFreeUse", SUBLEASE: "outFreeUse",
  // OUT — Off Hire
  OFF: "outOffHire", OFH: "outOffHire", OFHIRE: "outOffHire", OFFHIRE: "outOffHire",
};

function canonicalCode(value: string): string {
  return value.normalize("NFKC").replace(/[^A-Z0-9]/gi, "").toUpperCase();
}

function mapCarrier(value: string): string {
  const exact = carrierMap[value];
  if (exact) return exact;

  const canonical = canonicalCode(value);
  const alias = Object.entries(carrierMap).find(([key]) => canonicalCode(key) === canonical)?.[1];
  if (alias) return alias;
  if (canonical.startsWith("VSB")) return "VSB";

  return CARRIERS.find(item => canonicalCode(item) === canonical) ?? value;
}

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function datePart(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function configuredJson(name: string): Record<string, unknown> {
  const value = process.env[name];
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("must be an object");
    return parsed as Record<string, unknown>;
  } catch (error) {
    throw new Error(`${name} harus berupa JSON object yang valid: ${error instanceof Error ? error.message : "format salah"}`);
  }
}

let refreshedHtrToken: string | null = null;

function htrTokenFromPayload(payload: unknown): string | null {
  if (!payload) return null;
  if (typeof payload === "string") {
    const value = payload.trim();
    return value ? (value.toLowerCase().startsWith("bearer ") ? value : `Bearer ${value}`) : null;
  }
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const token = htrTokenFromPayload(item);
      if (token) return token;
    }
    return null;
  }
  if (typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  for (const key of ["token", "Token", "accessToken", "access_token", "jwt", "JWT", "Authorization", "authorization", "authToken", "AuthToken"] ) {
    if (typeof record[key] === "string" && record[key].trim()) return htrTokenFromPayload(record[key]);
  }
  for (const key of ["Data", "data", "Result", "result"]) {
    const token = htrTokenFromPayload(record[key]);
    if (token) return token;
  }
  return null;
}

function htrTokenExpiry(token: string): number | null {
  const raw = token.replace(/^Bearer\s+/i, "").trim();
  const payloadPart = raw.split(".")[1];
  if (!payloadPart) return null;
  try {
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as Record<string, unknown>;
    if (typeof payload.exp === "number") return payload.exp * 1000;
    if (typeof payload.exp === "string" && /^\d+$/.test(payload.exp)) return Number(payload.exp) * 1000;
    if (typeof payload.Expire === "string") {
      const expiry = Date.parse(payload.Expire.replace(" ", "T"));
      if (!Number.isNaN(expiry)) return expiry;
    }
  } catch {
    return null;
  }
  return null;
}

function htrTokenNeedsRefresh(token: string): boolean {
  const expiry = htrTokenExpiry(token);
  return expiry !== null && expiry <= Date.now() + 30 * 60 * 1000;
}

function isHtrAuthFailure(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;
  const nested = record.Data && typeof record.Data === "object" ? record.Data as Record<string, unknown> : {};
  const code = record.ErrorCode ?? record.errorCode ?? nested.ErrorCode ?? nested.errorCode;
  const message = [record.Msg, record.Message, record.msg, record.message, nested.Msg, nested.Message]
    .filter(value => typeof value === "string")
    .join(" ")
    .toLowerCase();
  return code === 401 || message.includes("token") && (message.includes("expired") || message.includes("过期") || message.includes("kedaluwarsa") || message.includes("expire"));
}

function replaceHtrCredentials(value: unknown, username: string, password: string): unknown {
  if (typeof value === "string") return value.replaceAll("{username}", username).replaceAll("{password}", password);
  if (Array.isArray(value)) return value.map(item => replaceHtrCredentials(item, username, password));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceHtrCredentials(item, username, password)]));
  }
  return value;
}

async function loginHtr(): Promise<string> {
  const url = process.env.HTR_LOGIN_URL?.trim();
  const username = process.env.HTR_USERNAME?.trim();
  const password = process.env.HTR_PASSWORD?.trim();
  if (!url || !username || !password) throw new Error("HTR username/password belum dikonfigurasi.");
  const method = process.env.HTR_LOGIN_METHOD?.toUpperCase() || "POST";
  const headers: Record<string, string> = { "Content-Type": "application/json", ...configuredJson("HTR_LOGIN_HEADERS") };
  const bodyOverride = configuredJson("HTR_LOGIN_BODY");
  const loginPassword = process.env.HTR_LOGIN_PASSWORD_FORMAT?.trim().toLowerCase() === "md5"
    ? createHash("md5").update(password).digest("hex")
    : password;
  const body = Object.assign(
    {
      [process.env.HTR_LOGIN_USERNAME_FIELD?.trim() || "UserName"]: username,
      [process.env.HTR_LOGIN_PASSWORD_FIELD?.trim() || "Password"]: loginPassword,
    },
    replaceHtrCredentials(bodyOverride, username, password) as Record<string, unknown>,
  );
  const response = await fetch(url, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const payload: unknown = await response.json();
  if (!response.ok) throw new Error(`Login HTR mengembalikan HTTP ${response.status}.`);
  if (isHtrAuthFailure(payload)) throw new Error("Login HTR ditolak.");
  const token = htrTokenFromPayload(payload);
  if (!token) throw new Error("Respons login HTR tidak menyertakan token.");
  refreshedHtrToken = token;
  return token;
}

async function getHtrApiToken(): Promise<string | null> {
  const token = refreshedHtrToken || process.env.HTR_API_TOKEN?.trim() || null;
  if (!token) return null;
  if (process.env.HTR_LOGIN_URL && process.env.HTR_USERNAME && process.env.HTR_PASSWORD && htrTokenNeedsRefresh(token)) {
    return loginHtr();
  }
  return token;
}

function replaceDate(value: unknown, date: string): unknown {
  if (typeof value === "string") return value.replaceAll("{date}", date);
  if (Array.isArray(value)) return value.map(item => replaceDate(item, date));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceDate(item, date)]));
  }
  return value;
}

function defaultBody(direction: Direction, date: string): Record<string, unknown> {
  const taskName = direction === "in" ? "CY\u8fdb\u573a" : "CY\u51fa\u573a";
  const dateField = direction === "in" ? "GetIn" : "GetOut";
  return {
    IsOutsideTake: "",
    [`Begin${dateField}Date`]: `${date} 00:00:00`,
    [`End${dateField}Date`]: `${date} 23:59:59`,
    CntrSize: null,
    CntrType: null,
    CyId: null,
    CyIdArray: [],
    QueryAmt: false,
    TaskName: taskName,
    Vsl: null,
    limit: 999999,
  };
}

async function requestHtr(direction: Direction, date: string): Promise<HtrRow[]> {
  const method = process.env.HTR_API_METHOD?.toUpperCase() || "POST";
  const url = new URL(process.env.HTR_API_URL || HTR_API_URL);
  const query = configuredJson(direction === "in" ? "HTR_INBOUND_QUERY" : "HTR_OUTBOUND_QUERY");
  for (const [key, value] of Object.entries(replaceDate(query, date) as Record<string, unknown>)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  for (const [key, value] of Object.entries(configuredJson("HTR_API_HEADERS"))) {
    if (typeof value === "string") headers[key] = value;
  }
  let apiToken = await getHtrApiToken();
  if (apiToken) headers[process.env.HTR_API_TOKEN_HEADER?.trim() || "token"] = apiToken;
  const bodyOverride = process.env[direction === "in" ? "HTR_INBOUND_BODY" : "HTR_OUTBOUND_BODY"]
    ? configuredJson(direction === "in" ? "HTR_INBOUND_BODY" : "HTR_OUTBOUND_BODY")
    : {};
  const bodyConfig = { ...defaultBody(direction, date), ...replaceDate(bodyOverride, date) as Record<string, unknown> };
  let response = await fetch(url, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(replaceDate(bodyConfig, date)),
    cache: "no-store",
  });
  let payload: unknown = await response.json();
  if (isHtrAuthFailure(payload) || response.status === 401) {
    if (!process.env.HTR_LOGIN_URL || !process.env.HTR_USERNAME || !process.env.HTR_PASSWORD) {
      throw new Error("Sesi HTR kedaluwarsa dan username/password login belum dikonfigurasi.");
    }
    refreshedHtrToken = null;
    apiToken = await loginHtr();
    headers[process.env.HTR_API_TOKEN_HEADER?.trim() || "token"] = apiToken;
    response = await fetch(url, {
      method,
      headers,
      body: method === "GET" ? undefined : JSON.stringify(replaceDate(bodyConfig, date)),
      cache: "no-store",
    });
    payload = await response.json();
  }
  if (!response.ok) throw new Error(`HTR ${direction.toUpperCase()} mengembalikan HTTP ${response.status}.`);
  const data = payload && typeof payload === "object" && "Data" in payload
    ? (payload as { Data?: { data?: unknown } }).Data?.data
    : payload && typeof payload === "object" && "data" in payload
      ? (payload as { data?: unknown }).data
      : null;
  if (!Array.isArray(data)) {
    const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const nested = root.Data && typeof root.Data === "object" ? root.Data as Record<string, unknown> : {};
    const messages = [root.Code, root.Message, root.Msg, nested.Code, nested.Message, nested.Msg]
      .filter(value => typeof value === "string" && value.trim())
      .join(" | ");
    const keys = Object.keys(root).join(", ");
    throw new Error(
      `Respons HTR ${direction.toUpperCase()} tidak memiliki Data.data berupa array.`
      + ` Keys: ${keys || "(kosong)"}. ${messages ? `Pesan HTR: ${messages}` : ""}`,
    );
  }
  return data as HtrRow[];
}

function mapRows(rows: HtrRow[], direction: Direction, date: string): SyncItem[] {
  const aggregated = new Map<string, SyncItem>();
  const issues = new Set<string>();
  for (const row of rows) {
    const reason = String(direction === "in" ? row.GetInReason : row.GetOutReason).trim().toUpperCase();
    const reasonValue = String(direction === "in" ? row.GetInReasonValue : row.GetOutReasonValue).trim().toUpperCase();
    if (direction === "out" && !datePart(row.GetOutDate)) continue;
    const rawCarrier = String(row.CarrierCode ?? row.CntrOwerCode ?? "").trim().toUpperCase();
    const carrier = mapCarrier(rawCarrier);
    const size = `${String(row.CntrSize ?? "").trim()}${String(row.CntrType ?? "").trim().toUpperCase()}`
      .replace(/[^A-Z0-9]/g, "");
    const normalizedSize = canonicalCode(size);
    const containerType = normalizedSize === "400H"
      ? "40HC"
      : normalizedSize === "40OH"
        ? "40HR"
      : sizeMap[size] ?? sizeMap[normalizedSize];
    const field = activityMap[reason] ?? activityMap[reasonValue];
    const rowDate = datePart(direction === "in" ? row.GetInDate : row.GetOutDate);
    if (!rawCarrier) {
      issues.add("carrier (kosong)");
    } else if (!CARRIERS.includes(carrier as (typeof CARRIERS)[number])) {
      console.warn(`Unknown HTR carrier stored as raw code: ${rawCarrier}`);
    }
    if (!containerType) {
      console.warn(
        `[HTR] Skip baris tidak dikenal: container size=${JSON.stringify(row.CntrSize)} type=${JSON.stringify(row.CntrType)}`
        + ` -> ${normalizedSize || "(kosong)"}`,
      );
      issues.add(
        `container size=${JSON.stringify(row.CntrSize)} type=${JSON.stringify(row.CntrType)}`
        + ` -> ${normalizedSize || "(kosong)"}`,
      );
    }
    else if (!field || (direction === "in" && !IN_FIELDS.includes(field as (typeof IN_FIELDS)[number]))
      || (direction === "out" && !OUT_FIELDS.includes(field as (typeof OUT_FIELDS)[number]))) {
      console.warn(`[HTR] Skip activity tidak dikenal: ${direction} activity "${reason || reasonValue || "(kosong)"}"`);
      issues.add(`${direction} activity ${reason || reasonValue || "(kosong)"}`);
    } else if (rowDate !== date) {
      // baris tanggal berbeda — skip saja, bukan error
      console.warn(`[HTR] Skip baris tanggal berbeda: rowDate=${rowDate} vs requested=${date}`);
    } else {
      const key = `${date}|${carrier}`;
      const item = aggregated.get(key) ?? {
        date, carrier, directions: [], counts: {
          inImport: { ...ZERO }, inOB: { ...ZERO }, inOnHire: { ...ZERO },
          outExport: { ...ZERO }, outRepo: { ...ZERO }, outFreeUse: { ...ZERO }, outOffHire: { ...ZERO },
        },
      };
      if (!item.directions.includes(direction)) item.directions.push(direction);
      item.counts[field][containerType]++;
      aggregated.set(key, item);
    }
  }
  // Warn saja — jangan throw, agar satu kode asing tidak gagalkan seluruh sync
  if (issues.size) {
    console.warn(
      `[HTR] ${direction.toUpperCase()} ${date}: ${issues.size} jenis baris di-skip`
      + ` (${[...issues].slice(0, 5).join("; ")})`,
    );
  }
  return [...aggregated.values()];
}

export async function syncHtrDate(date: string): Promise<{ date: string; rows: number; carriers: number }> {
  if (!isValidDate(date)) throw new Error("Tanggal sinkronisasi tidak valid.");
  const inbound = mapRows(await requestHtr("in", date), "in", date);
  const outbound = mapRows(await requestHtr("out", date), "out", date);
  const items = new Map<string, SyncItem>();
  for (const item of [...inbound, ...outbound]) {
    const existing = items.get(`${item.date}|${item.carrier}`);
    if (!existing) items.set(`${item.date}|${item.carrier}`, item);
    else {
      existing.directions = [...new Set([...existing.directions, ...item.directions])];
      for (const field of [...IN_FIELDS, ...OUT_FIELDS]) {
        for (const type of CONTAINER_TYPES) existing.counts[field][type] += item.counts[field][type];
      }
    }
  }

  // Buang item yang semua movement-nya nol — tidak ada aktivitas hari itu, tidak perlu disimpan
  for (const [key, item] of items) {
    const hasAnyMovement = [...IN_FIELDS, ...OUT_FIELDS].some(
      field => CONTAINER_TYPES.some(type => item.counts[field][type] > 0),
    );
    if (!hasAnyMovement) items.delete(key);
  }
  const carriers = [...items.values()].map(item => item.carrier);
  const [existingRecords, previousRecords] = await Promise.all([
    prisma.dailyMovement.findMany({ where: { date, carrier: { in: carriers } } }),
    prisma.dailyMovement.findMany({
      where: { carrier: { in: carriers }, date: { lt: date } },
      orderBy: { date: "desc" },
    }),
  ]);
  const operations = [...items.values()].map(item => {
    const update: Prisma.DailyMovementUpdateInput = {};
    for (const field of item.directions.flatMap(dir => dir === "in" ? IN_FIELDS : OUT_FIELDS)) {
      update[field] = { ...item.counts[field] };
    }
    const existing = existingRecords.find(record => record.carrier === item.carrier);
    const previous = previousRecords.find(record => record.carrier === item.carrier);
    const existingOpening = existing?.openingStock as Partial<ContainerCounts> | undefined;
    const hasOpening = existingOpening
      && CONTAINER_TYPES.some(type => Number(existingOpening[type] ?? 0) !== 0);
    const openingStock = hasOpening
      ? undefined
      : previous
        ? closingStock(previous)
        : { ...ZERO };
    if (openingStock) update.openingStock = openingStock as unknown as Prisma.InputJsonValue;
    return prisma.dailyMovement.upsert({
      where: { date_carrier: { date: item.date, carrier: item.carrier } },
      create: {
        date: item.date, carrier: item.carrier,
        inImport: { ...item.counts.inImport }, inOB: { ...item.counts.inOB }, inOnHire: { ...item.counts.inOnHire },
        outExport: { ...item.counts.outExport }, outRepo: { ...item.counts.outRepo },
        outFreeUse: { ...item.counts.outFreeUse }, outOffHire: { ...item.counts.outOffHire },                         openingStock: (openingStock ?? { ...ZERO }) as unknown as Prisma.InputJsonValue,
      },
      update,
    });
  });
  await prisma.$transaction(operations);
  return { date, rows: inbound.length + outbound.length, carriers: items.size };
}

export function getPreviousDate(timeZone = process.env.HTR_TIMEZONE || "Asia/Jakarta"): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date());
  const now = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const date = new Date(Date.UTC(Number(now.year), Number(now.month) - 1, Number(now.day) - 1));
  return date.toISOString().slice(0, 10);
}
