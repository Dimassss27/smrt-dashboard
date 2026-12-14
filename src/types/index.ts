// ============================================================
// Types — SMRT AI Dashboard
// ============================================================

export type UserRole = "finance" | "equipment" | "operational" | "repair" | "hrmanagement" | "it" | "surveyor";

export interface UserProfile {
  id: string;
  name: string;
  role: UserRole;
  division: string;
  avatar: string;
}

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  roles: UserRole[];
  badge?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  tableData?: TableData;
  isLoading?: boolean;
}

export interface TableData {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  summary?: string;
}

export interface BillingRecord {
  id: string;
  invoiceNo: string;
  client: string;
  vessel: string;
  voyage: string;
  amount: number;
  currency: string;
  status: "paid" | "pending" | "overdue";
  dueDate: string;
  issuedDate: string;
}

export interface ContainerRecord {
  id: string;
  containerNo: string;
  type: "20GP" | "40GP" | "40HC" | "20RF";
  status: "available" | "in-use" | "maintenance" | "damaged";
  location: string;
  gateIn?: string;
  gateOut?: string;
  sealNo?: string;
  client?: string;
}

export interface PrepaymentRecord {
  id: string;
  client: string;
  amount: number;
  currency: string;
  status: "confirmed" | "pending" | "applied";
  date: string;
  reference: string;
}

// ── Daily Movement (SMRT Template) ────────────────────────────
// Container types matching the real SMRT template
export const CONTAINER_TYPES = ["20", "40GP", "40HC", "40HR", "45"] as const;
export type ContainerType = (typeof CONTAINER_TYPES)[number];

// IN movement types
export const IN_MOVEMENTS = ["IMPORT", "OB", "ONHIRE"] as const;
export type InMovement = (typeof IN_MOVEMENTS)[number];

// OUT movement types
export const OUT_MOVEMENTS = ["EXPORT", "REPO", "FREEUSE", "OFFHIRE"] as const;
export type OutMovement = (typeof OUT_MOVEMENTS)[number];

// Container counts for a movement type
export interface ContainerCounts {
  "20": number;
  "40GP": number;
  "40HC": number;
  "40HR": number;   // 40' HR/FR/OT (Reefer/Flat/Open Top)
  "45": number;
}

// Per-carrier per-date record
export interface DailyMovementRecord {
  id: string;
  date: string;              // ISO date "2026-11-01"
  carrier: string;          // "SITC", "CMA", etc.
  // IN movements
  inImport: ContainerCounts;
  inOB: ContainerCounts;
  inOnHire: ContainerCounts;
  // OUT movements
  outExport: ContainerCounts;
  outRepo: ContainerCounts;
  outFreeUse: ContainerCounts;
  outOffHire: ContainerCounts;
  // Stock
  stock: ContainerCounts;
  openingStock: ContainerCounts;
}

// Aggregated daily summary (all carriers combined)
export interface DailySummary {
  date: string;
  inImport: ContainerCounts;
  inOB: ContainerCounts;
  inOnHire: ContainerCounts;
  outExport: ContainerCounts;
  outRepo: ContainerCounts;
  outFreeUse: ContainerCounts;
  outOffHire: ContainerCounts;
  stock: ContainerCounts;
  totalBoxIn: number;
  totalBoxOut: number;
  totalInOut: number;   // IN + OUT (total throughput)
  teuIn: number;
  teuOut: number;
  teuStock: number;
  totalBoxStock: number;
}

// Full carrier list matching Excel sheet tabs exactly
export const CARRIERS = [
  // Primary carriers (match sheet tabs in template)
  "SITC", "CMA", "HGL", "INF", "YASUDA", "ASL", "SLA",
  "SITC COWIN", "WINFAST", "UFC", "QINGDAO HLT",
  // Others (from remaining sheet tabs)
  "BSL", "MAP", "SQIL", "JCCL", "MTSN", "VSB", "HGCL",
  "WHL", "FCL", "SNG", "ICON", "VAST", "LX", "MUSKAN",
  "SAFETRANS", "MAXON", "MWN", "CARU", "FDL", "OZTL",
  "TSLINE", "HKML", "LKA", "SEALEAD", "TCLC", "MHL",
  "TIL", "CAI", "TGL", "APL", "KCA-OVP", "KCA", "DHC", "SLG",
  "CULINES", "NOBEL", "SGMW", "EW",
] as const;

export interface AttachedFile {
  name: string;
  type: "excel" | "csv" | "other";
  /** Serialised rows from the spreadsheet, ready to pass to AI */
  rows: Record<string, string | number | null>[];
  /** Raw text summary for display in the chat bubble */
  preview: string;
}
