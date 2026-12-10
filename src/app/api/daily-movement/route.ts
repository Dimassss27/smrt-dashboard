import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/auth";
import { CARRIERS, CONTAINER_TYPES, type ContainerCounts } from "@/types";

type MovementField =
  | "inImport" | "inOB" | "inOnHire"
  | "outExport" | "outRepo" | "outFreeUse" | "outOffHire";

const inFields = ["inImport", "inOB", "inOnHire"] as const;
const outFields = ["outExport", "outRepo", "outFreeUse", "outOffHire"] as const;
const fields = [...inFields, ...outFields] as const;
const zero: ContainerCounts = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };

type UploadItem = {
  date: string;
  carrier: string;
  directions: ("in" | "out")[];
  openingStock: ContainerCounts | null;
  counts: Record<MovementField, ContainerCounts>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCounts(value: unknown, allowNegative = false): value is ContainerCounts {
  return isObject(value) && CONTAINER_TYPES.every(
    key => typeof value[key] === "number" && Number.isSafeInteger(value[key]) && (allowNegative || value[key] >= 0),
  );
}

function isMovementCounts(value: unknown): value is Record<MovementField, ContainerCounts> {
  return isObject(value) && fields.every(field => isCounts(value[field]));
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parseUpload(value: unknown): UploadItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20000) return null;
  const result: UploadItem[] = [];
  const keys = new Set<string>();
  for (const item of value) {
    if (!isObject(item) || !validDate(item.date) || typeof item.carrier !== "string"
      || !CARRIERS.some(carrier => carrier === item.carrier)
      || !Array.isArray(item.directions) || item.directions.length < 1
      || item.directions.length > 2
      || !item.directions.every(dir => dir === "in" || dir === "out")
      || new Set(item.directions).size !== item.directions.length
      || !(item.openingStock === null || isCounts(item.openingStock, true))
      || !isMovementCounts(item.counts)) {
      return null;
    }
    const key = `${item.date}|${item.carrier}`;
    if (keys.has(key)) return null;
    keys.add(key);
    result.push({
      date: item.date,
      carrier: item.carrier,
      directions: item.directions,
      openingStock: item.openingStock,
      counts: item.counts,
    });
  }
  return result;
}

export async function GET() {
  const denied = await guard();
  if (denied) return denied;
  try {
    const movements = await prisma.dailyMovement.findMany({ orderBy: [{ date: "asc" }, { carrier: "asc" }] });
    for (const row of movements) {
      if (!fields.every(field => isCounts(row[field])) || !isCounts(row.openingStock, true)) {
        console.error("Invalid stored daily movement counts", row.id);
        return Response.json({ error: "Data movement di database tidak valid." }, { status: 500 });
      }
    }
    return Response.json({ movements }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to load daily movement from MySQL", error);
    return Response.json({ error: "Gagal memuat data dari MySQL. Periksa koneksi dan migrasi database." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const denied = await guard(["equipment", "it"]);
  if (denied) return denied;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Format permintaan tidak valid." }, { status: 400 });
  }
  const items = parseUpload(body);
  if (!items) return Response.json({ error: "Data movement tidak valid atau terlalu banyak." }, { status: 400 });

  try {
    const operations = items.map(item => {
      const update: Prisma.DailyMovementUpdateInput = {};
      if (item.directions.includes("in")) {
        for (const field of inFields) update[field] = { ...item.counts[field] };
      }
      if (item.directions.includes("out")) {
        for (const field of outFields) update[field] = { ...item.counts[field] };
      }
      if (item.openingStock) update.openingStock = { ...item.openingStock };
      return prisma.dailyMovement.upsert({
        where: { date_carrier: { date: item.date, carrier: item.carrier } },
        create: {
          date: item.date,
          carrier: item.carrier,
          inImport: { ...(item.directions.includes("in") ? item.counts.inImport : zero) },
          inOB: { ...(item.directions.includes("in") ? item.counts.inOB : zero) },
          inOnHire: { ...(item.directions.includes("in") ? item.counts.inOnHire : zero) },
          outExport: { ...(item.directions.includes("out") ? item.counts.outExport : zero) },
          outRepo: { ...(item.directions.includes("out") ? item.counts.outRepo : zero) },
          outFreeUse: { ...(item.directions.includes("out") ? item.counts.outFreeUse : zero) },
          outOffHire: { ...(item.directions.includes("out") ? item.counts.outOffHire : zero) },
          openingStock: { ...(item.openingStock ?? zero) },
        },
        update,
      });
    });
    await prisma.$transaction(operations);
    return Response.json({ saved: items.length });
  } catch (error) {
    console.error("Failed to save daily movement to MySQL", error);
    return Response.json({ error: "Gagal menyimpan data ke MySQL. Periksa koneksi dan migrasi database." }, { status: 503 });
  }
}
