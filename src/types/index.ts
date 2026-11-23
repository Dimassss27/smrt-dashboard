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
