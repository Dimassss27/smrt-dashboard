import type { UserRole } from "@/types";

export const ROLES: UserRole[] = [
  "finance", "equipment", "operational", "repair", "hrmanagement", "it", "surveyor",
];

export const ROLE_DIVISIONS: Record<UserRole, string> = {
  finance: "Finance & Billing",
  equipment: "Equipment & Depot",
  operational: "Operations & Management",
  repair: "Repair Operation",
  hrmanagement: "HR Management",
  it: "Information Technology",
  surveyor: "Surveyor Division",
};

export function isRole(value: unknown): value is UserRole {
  return typeof value === "string" && (ROLES as string[]).includes(value);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? "")).toUpperCase();
}
