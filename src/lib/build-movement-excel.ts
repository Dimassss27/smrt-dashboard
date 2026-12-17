/**
 * Server-side Excel builder untuk Daily Movement Report.
 * Mengisi template SMRT identik dengan fungsi exportToExcel di _client.tsx.
 * Bisa dipakai di Node.js (email scheduler) maupun browser (via _client.tsx).
 */
import JSZip from "jszip";
import {
  CONTAINER_TYPES,
  type ContainerCounts,
  type DailyMovementRecord,
} from "@/types";

// ── Types ────────────────────────────────────────────────────────────────────

type MovementField =
  | "inImport" | "inOB" | "inOnHire"
  | "outExport" | "outRepo" | "outFreeUse" | "outOffHire";

// ── Constants ────────────────────────────────────────────────────────────────

export const TEMPLATE_CARRIERS = [
  "SITC", "CMA", "HGL", "INF", "YASUDA", "ASL", "SLA",
  "SITC COWIN", "WINFAST", "UFC", "QINGDAO HLT",
  "BSL", "MAP", "SQIL", "JCCL", "MTSN", "VSB", "HGCL",
  "WHL", "FCL", "SNG", "ICON", "VAST", "LX", "MUSKAN",
  "SAFETRANS", "MAXON", "MWN", "CARU", "FDL", "OZTL",
  "TSLINE", "HKML", "LKA", "SEALEAD", "TCLC", "MHL",
  "TIL", "CAI", "TGL", "APL", "KCA-OVP", "KCA", "DHC", "SLG",
  "CULINES", "NOBEL", "SGMW", "EW",
];

const ZERO_COUNTS: ContainerCounts = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };
const COUNT_KEYS = ["20", "40GP", "40HC", "40HR", "45"] as const;

const MONTHS = [
  "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
  "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
];

const SUMMARY_CARRIERS = [
  "SITC", "CMA", "HGL", "INFINITY", "ASL", "WINFAST", "SLA", "UFC", "SITC COWIN",
  "MAP", "BSL", "QINGDAO", "YASUDA", "SQIL", "JCCL", "MTSN", "VSB", "HGCL", "WHL",
  "FCL", "SNG", "ICON", "VAST", "LX PANTOS", "SAFETRANS", "MUSKAN", "MAXON", "MWN",
  "CARU", "FDL", "OZTL", "TSLINE", "HMKL", "LKA", "KCA-OVP", "SEALEAD", "MOHILL",
  "CAI", "TIL", "TGL", "NOBEL", "KCA", "DHC", "CULINES", "SGMW", "EW", "APL", "TCLC",
];

const DETAILS_CARRIERS = [
  "SITC", "CMA", "HGL", "WINFAST", "UFC", "INF", "YASUDA", "ASL", "SITC COWIN",
  "BSL", "MAP", "QINGDAO HLT", "SQIL", "SLA", "JCCL", "MTSN", "VSB", "HGCL",
  "WHL", "FCL", "SNG", "ICON", "VAST", "LX", "SAFETRANS", "MUSKAN", "MAXON",
  "CARU", "FDL", "OZTL", "TSLINE", "HKML", "LKA", "KCA-OVP", "CAI", "SEALEAD",
  "TIL", "MHL", "TGL", "MWN", "KCA", "DHC", "CULINES", "APL", "NOBEL", "SGMW", "EW", "TCLC",
];

const CARRIER_ALIASES: Record<string, string> = {
  INFINITY: "INF", QINGDAO: "QINGDAO HLT", "LX PANTOS": "LX",
  HMKL: "HKML", MOHILL: "MHL",
};

const SUMMARY_BLOCKS = [
  { header: 20, firstData: 23, width: 6, inFields: ["inImport"] as MovementField[], outFields: ["outExport"] as MovementField[] },
  { header: 36, firstData: 39, width: 6, inFields: ["inOB"] as MovementField[], outFields: ["outRepo"] as MovementField[] },
  { header: 52, firstData: 55, width: 6, inFields: ["inOnHire"] as MovementField[], outFields: ["outOffHire"] as MovementField[] },
  { header: 67, firstData: 70, width: 3, inFields: [] as MovementField[], outFields: ["outFreeUse"] as MovementField[] },
  { header: 83, firstData: 86, width: 6, inFields: ["inImport", "inOB", "inOnHire"] as MovementField[], outFields: ["outExport", "outRepo", "outFreeUse", "outOffHire"] as MovementField[] },
];

// ── Helpers ──────────────────────────────────────────────────────────────────

function excelColumnName(column: number): string {
  let value = column;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function excelSerial(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000) + 25569;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function teu(c: ContainerCounts): number {
  return c["20"] + (c["40GP"] + c["40HC"] + c["40HR"]) * 2 + c["45"] * 2;
}

function box(c: ContainerCounts): number {
  return c["20"] + c["40GP"] + c["40HC"] + c["40HR"] + c["45"];
}

function sumCounts(source: DailyMovementRecord[], carrier: string | undefined, fields: MovementField[]): ContainerCounts {
  const total = { ...ZERO_COUNTS };
  for (const record of source) {
    if (carrier && record.carrier !== carrier) continue;
    for (const field of fields) {
      for (const key of COUNT_KEYS) total[key] += record[field][key];
    }
  }
  return total;
}

function summaryValues(counts: ContainerCounts): [number, number, number] {
  return [counts["20"], counts["40GP"] + counts["40HC"] + counts["40HR"], counts["45"]];
}

function hasContainerCounts(c: ContainerCounts): boolean {
  return CONTAINER_TYPES.some(t => c[t] !== 0);
}

function calculateStock(records: DailyMovementRecord[]): DailyMovementRecord[] {
  const byCarrier = new Map<string, DailyMovementRecord[]>();
  for (const r of records) {
    const list = byCarrier.get(r.carrier) ?? [];
    list.push(r);
    byCarrier.set(r.carrier, list);
  }
  const result: DailyMovementRecord[] = [];
  for (const [, carrierRecords] of byCarrier) {
    const sorted = [...carrierRecords].sort((a, b) => a.date.localeCompare(b.date));
    let stock = { ...sorted[0].openingStock };
    for (const rec of sorted) {
      for (const key of COUNT_KEYS) {
        stock[key] = stock[key]
          + rec.inImport[key] + rec.inOB[key] + rec.inOnHire[key]
          - rec.outExport[key] - rec.outRepo[key] - rec.outFreeUse[key] - rec.outOffHire[key];
      }
      result.push({ ...rec, stock: { ...stock } });
    }
  }
  return result;
}

function buildCalendarRecords(
  records: DailyMovementRecord[],
  carrier: string,
  period: string,
  openingStock: ContainerCounts,
): DailyMovementRecord[] {
  const [yearText, monthText] = period.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const recordsByDate = new Map(records.map(r => [r.date, r]));
  const days = daysInMonth(year, month);
  const dailyRecords: DailyMovementRecord[] = [];
  for (let day = 1; day <= days; day++) {
    const date = `${yearText}-${monthText}-${String(day).padStart(2, "0")}`;
    const existing = recordsByDate.get(date);
    dailyRecords.push(existing ? { ...existing, openingStock: { ...openingStock } } : {
      id: `${carrier}-${date}`,
      date, carrier,
      inImport: { ...ZERO_COUNTS }, inOB: { ...ZERO_COUNTS }, inOnHire: { ...ZERO_COUNTS },
      outExport: { ...ZERO_COUNTS }, outRepo: { ...ZERO_COUNTS },
      outFreeUse: { ...ZERO_COUNTS }, outOffHire: { ...ZERO_COUNTS },
      stock: { ...ZERO_COUNTS }, openingStock: { ...openingStock },
    });
  }
  return calculateStock(dailyRecords);
}

function createMovementNumbers(
  records: DailyMovementRecord[],
  carrier: string | undefined,
  stock: ContainerCounts,
): number[] {
  const fields: MovementField[] = ["inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire"];
  const totals = Object.fromEntries(fields.map(f => [f, { ...ZERO_COUNTS }])) as Record<MovementField, ContainerCounts>;
  for (const record of records) {
    if (carrier && record.carrier !== carrier) continue;
    for (const f of fields) for (const k of COUNT_KEYS) totals[f][k] += record[f][k];
  }
  const inC = { ...ZERO_COUNTS };
  const outC = { ...ZERO_COUNTS };
  for (const f of ["inImport", "inOB", "inOnHire"] as const) for (const k of COUNT_KEYS) inC[k] += totals[f][k];
  for (const f of ["outExport", "outRepo", "outFreeUse", "outOffHire"] as const) for (const k of COUNT_KEYS) outC[k] += totals[f][k];
  return [
    ...COUNT_KEYS.map(k => totals.inImport[k]),
    ...COUNT_KEYS.map(k => totals.inOB[k]),
    ...COUNT_KEYS.map(k => totals.inOnHire[k]),
    teu(inC), box(inC),
    ...COUNT_KEYS.map(k => totals.outExport[k]),
    ...COUNT_KEYS.map(k => totals.outRepo[k]),
    ...COUNT_KEYS.map(k => totals.outFreeUse[k]),
    ...COUNT_KEYS.map(k => totals.outOffHire[k]),
    teu(outC), box(outC), box(inC) + box(outC),
    ...COUNT_KEYS.map(k => stock[k]), teu(stock), box(stock),
  ];
}

// ── JSZip XML patching ───────────────────────────────────────────────────────

async function getWorksheetPaths(zip: JSZip): Promise<Map<string, string>> {
  const workbook = zip.file("xl/workbook.xml");
  const relationships = zip.file("xl/_rels/workbook.xml.rels");
  if (!workbook || !relationships) throw new Error("Struktur worksheet template tidak valid.");
  const [workbookXml, relationshipsXml] = await Promise.all([
    workbook.async("string"), relationships.async("string"),
  ]);
  const targets = new Map<string, string>();
  for (const match of relationshipsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = match[1].match(/\bId="([^"]+)"/)?.[1];
    const target = match[1].match(/\bTarget="([^"]+)"/)?.[1];
    if (!id || !target) continue;
    targets.set(id, (target.startsWith("/") ? target.slice(1) : `xl/${target}`).replace(/\\/g, "/"));
  }
  const paths = new Map<string, string>();
  for (const match of workbookXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = match[1].match(/\bname="([^"]+)"/)?.[1];
    const rId = match[1].match(/\br:id="([^"]+)"/)?.[1];
    const path = rId ? targets.get(rId) : undefined;
    if (name && path) paths.set(name, path);
  }
  return paths;
}

function makeCellXml(attributes: string, value: string | number): string {
  const safeAttributes = attributes.replace(/\/\s*$/, "").replace(/\s+t="[^"]*"/g, "");
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Nilai angka Excel tidak valid.");
    return `<c${safeAttributes}><v>${value}</v></c>`;
  }
  const text = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<c${safeAttributes} t="inlineStr"><is><t>${text}</t></is></c>`;
}

function findDateRows(xml: string): number[] {
  const dates: { row: number; serial: number }[] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = Number(rowMatch[1]);
    const dateCell = rowMatch[2].match(new RegExp(`<c\\b[^>]*\\br="A${row}"[^>]*>[\\s\\S]*?<v>(\\d+(?:\\.\\d+)?)<\\/v>[\\s\\S]*?<\\/c>`));
    if (!dateCell) continue;
    const serial = Number(dateCell[1]);
    if (serial >= 40000 && serial <= 60000) dates.push({ row, serial });
  }
  return dates.sort((a, b) => a.serial - b.serial).map(d => d.row);
}

function patchWorksheetXml(xml: string, changes: Map<string, string | number>): string {
  const rowChanges = new Map<number, Map<string, string | number>>();
  for (const [address, value] of changes) {
    const match = address.match(/^([A-Z]+)(\d+)$/);
    if (!match) throw new Error(`Cell Excel tidak valid: ${address}`);
    const row = Number(match[2]);
    const values = rowChanges.get(row) ?? new Map<string, string | number>();
    values.set(address, value);
    rowChanges.set(row, values);
  }
  let sourceXml = xml;
  const existingRows = new Set([...sourceXml.matchAll(/<row\b[^>]*\br="(\d+)"/g)].map(m => Number(m[1])));
  for (const row of [...rowChanges.keys()].sort((a, b) => a - b)) {
    if (existingRows.has(row)) continue;
    const prevRow = [...existingRows].filter(e => e < row).sort((a, b) => b - a)[0];
    if (prevRow === undefined) throw new Error(`Baris ${row} tidak ditemukan pada template Excel.`);
    const prevXml = sourceXml.match(new RegExp(`<row\\b[^>]*\\br="${prevRow}"[^>]*>[\\s\\S]*?<\\/row>`))?.[0];
    if (!prevXml) throw new Error(`Format baris ${prevRow} tidak ditemukan pada template Excel.`);
    const newXml = prevXml
      .replace(new RegExp(`(\\br=")${prevRow}("[^>]*>)`), `$1${row}$2`)
      .replace(new RegExp(`(\\br="[A-Z]+)${prevRow}("[ >])`, "g"), `$1${row}$2`);
    sourceXml = sourceXml.replace(prevXml, `${prevXml}${newXml}`);
    existingRows.add(row);
  }
  const dimension = sourceXml.match(/<dimension\b[^>]*\bref="([^"]+)"/);
  if (dimension) {
    const endRow = Number(dimension[1].split(":").at(-1)?.match(/\d+$/)?.[0] ?? 0);
    const requiredEndRow = Math.max(endRow, ...rowChanges.keys());
    if (requiredEndRow > endRow) {
      sourceXml = sourceXml.replace(dimension[0], dimension[0].replace(/\d+(?=")/, String(requiredEndRow)));
    }
  }
  const changedRows = new Set<number>();
  const result = sourceXml.replace(/(<row\b[^>]*\br="(\d+)"[^>]*>)([\s\S]*?)(<\/row>)/g, (_, opening, rowText, body, closing) => {
    const rowNumber = Number(rowText);
    const values = rowChanges.get(rowNumber);
    if (!values) return _;
    changedRows.add(rowNumber);
    const cells = new Map<string, { column: number; xml: string }>();
    const rest = body.replace(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g, (
      _cell: string, attributes: string, columnName: string, cellRow: string,
    ) => {
      const address = `${columnName}${cellRow}`;
      const column = columnName.split("").reduce((t: number, l: string) => t * 26 + l.charCodeAt(0) - 64, 0);
      const value = values.get(address);
      cells.set(address, { column, xml: value === undefined ? _cell : makeCellXml(attributes, value) });
      return "";
    });
    for (const [address, value] of values) {
      if (cells.has(address)) continue;
      const columnName = address.match(/^[A-Z]+/)![0];
      const column = columnName.split("").reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0);
      const prevCell = [...sourceXml.matchAll(new RegExp(`<c\\b([^>]*\\br="${columnName}(\\d+)"[^>]*)(?:/?>)`, "g"))]
        .filter(m => Number(m[2]) < rowNumber)
        .sort((a, b) => Number(b[2]) - Number(a[2]))[0];
      const attributes = prevCell
        ? prevCell[1].replace(new RegExp(`\\br="${columnName}\\d+"`), `r="${address}"`)
        : ` r="${address}"`;
      cells.set(address, { column, xml: makeCellXml(attributes, value) });
    }
    const ordered = [...cells.values()].sort((a, b) => a.column - b.column).map(c => c.xml).join("");
    return `${opening}${ordered}${rest}${closing}`;
  });
  for (const row of rowChanges.keys()) {
    if (!changedRows.has(row)) throw new Error(`Baris ${row} tidak ditemukan pada template Excel.`);
  }
  return result;
}

async function updateChartCaches(
  zip: JSZip,
  sheetPaths: Map<string, string>,
  changes: Map<string, Map<string, string | number>>,
  month: number,
): Promise<void> {
  const sourceRows = new Map([[33, 22 + month], [49, 38 + month], [65, 54 + month], [80, 69 + month], [96, 85 + month]]);
  for (const [path, file] of Object.entries(zip.files)) {
    if (!/^xl\/charts\/chart\d+\.xml$/.test(path) || file.dir) continue;
    const chart = await file.async("string");
    const updated = chart.replace(/<c:ser\b[\s\S]*?<\/c:ser>/g, series => {
      const withPeriod = series.replace(/<c:f>([\s\S]*?)<\/c:f>/g, (formulaXml, formula: string) => {
        if (!/^(?:'Summary-movement'|Summary-movement)!/.test(formula)) return formulaXml;
        const remapped = formula.replace(/(\$?)(33|49|65|80|96)(?=:|$)/g, (_m: string, abs: string, row: string) =>
          `${abs}${sourceRows.get(Number(row)) ?? row}`);
        return `<c:f>${remapped}</c:f>`;
      });
      return withPeriod.replace(/<c:numRef>[\s\S]*?<\/c:numRef>/g, refXml => {
        const formula = refXml.match(/<c:f>([\s\S]*?)<\/c:f>/)?.[1];
        const ref = formula?.match(/(?:'([^']+)'|([^!]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?/);
        if (!formula || !ref) return refXml;
        const sheetName = ref[1] ?? ref[2];
        const sheetPath = sheetPaths.get(sheetName);
        const vals = sheetPath ? changes.get(sheetPath) : undefined;
        if (!vals) return refXml;
        const firstCol = ref[3].split("").reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0);
        const firstRow = Number(ref[4]);
        const lastCol = ref[5] ? ref[5].split("").reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0) : firstCol;
        const lastRow = Number(ref[6] ?? ref[4]);
        const points: number[] = [];
        for (let row = firstRow; row <= lastRow; row++) {
          for (let col = firstCol; col <= lastCol; col++) {
            const v = vals.get(`${excelColumnName(col)}${row}`);
            if (typeof v !== "number") return refXml;
            points.push(v);
          }
        }
        return refXml.replace(/<c:pt\b([^>]*\bidx="(\d+)"[^>]*)>([\s\S]*?)<\/c:pt>/g, (pt, attrs, idx, body) => {
          const v = points[Number(idx)];
          if (v === undefined) return pt;
          return `<c:pt${attrs}>${body.replace(/<c:v>[\s\S]*?<\/c:v>/, `<c:v>${v}</c:v>`)}</c:pt>`;
        });
      });
    });
    zip.file(path, updated);
  }
}

// ── Main export ──────────────────────────────────────────────────────────────

/**
 * Build Excel buffer identik dengan exportToExcel di _client.tsx.
 * @param templateBuffer  Buffer dari file smrt-daily-movement-template.xlsx
 * @param allRecords      Semua DailyMovementRecord (semua bulan yang tersedia)
 * @param periodRecords   Records untuk bulan yang akan diekspor
 * @param period          "YYYY-MM"
 */
export async function buildMovementExcel(
  templateBuffer: Buffer | ArrayBuffer,
  allRecords: DailyMovementRecord[],
  periodRecords: DailyMovementRecord[],
  period: string,
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(templateBuffer);
  const sheetPaths = await getWorksheetPaths(zip);
  const changes = new Map<string, Map<string, string | number>>();

  const put = (sheetName: string, address: string, value: string | number) => {
    const path = sheetPaths.get(sheetName);
    if (!path) throw new Error(`Sheet "${sheetName}" tidak ditemukan di template.`);
    let m = changes.get(path);
    if (!m) { m = new Map(); changes.set(path, m); }
    m.set(address, value);
  };

  const [yearText, monthText] = period.split("-");
  const year = Number(yearText);
  const month = Number(monthText);

  // Group allRecords by month
  const monthRecords = new Map<string, DailyMovementRecord[]>();
  for (const record of allRecords) {
    const ym = record.date.slice(0, 7);
    const group = monthRecords.get(ym) ?? [];
    group.push(record);
    monthRecords.set(ym, group);
  }

  const today = new Date();

  // ── Summary-movement sheet ────────────────────────────────────────────────
  for (let summaryMonth = 1; summaryMonth <= 12; summaryMonth++) {
    const ym = `${year}-${String(summaryMonth).padStart(2, "0")}`;
    const monthly = monthRecords.get(ym) ?? [];
    const movFields: MovementField[] = ["inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire"];
    const latestMovement = monthly.reduce(
      (latest, r) => movFields.some(f => COUNT_KEYS.some(k => r[f][k] !== 0)) && r.date > latest ? r.date : latest,
      "",
    );
    const isCurrentMonth = year === today.getFullYear() && summaryMonth === today.getMonth() + 1;
    const dataDay = isCurrentMonth && latestMovement ? Number(latestMovement.slice(-2)) : daysInMonth(year, summaryMonth);
    const dataDate = excelSerial(year, summaryMonth, dataDay);

    for (const block of SUMMARY_BLOCKS) {
      const row = block.firstData + summaryMonth - 1;
      put("Summary-movement", `B${row}`, year);
      put("Summary-movement", `C${row}`, dataDate);
      put("Summary-movement", `KE${row}`, year);
      put("Summary-movement", `KF${row}`, dataDate);

      for (let i = 0; i < SUMMARY_CARRIERS.length; i++) {
        const carrier = CARRIER_ALIASES[SUMMARY_CARRIERS[i]] ?? SUMMARY_CARRIERS[i];
        const inC = sumCounts(monthly, carrier, block.inFields);
        const outC = sumCounts(monthly, carrier, block.outFields);
        const inV = summaryValues(inC);
        const outV = summaryValues(outC);
        const startCol = 4 + i * block.width;
        for (let vi = 0; vi < inV.length; vi++) {
          if (block.width === 3) {
            put("Summary-movement", `${excelColumnName(startCol + vi)}${row}`, outV[vi]);
          } else {
            put("Summary-movement", `${excelColumnName(startCol + vi)}${row}`, inV[vi]);
            put("Summary-movement", `${excelColumnName(startCol + vi + 3)}${row}`, outV[vi]);
          }
        }
      }
      const totalIn = sumCounts(monthly, undefined, block.inFields);
      const totalOut = sumCounts(monthly, undefined, block.outFields);
      const totalV = summaryValues(block.width === 3 ? totalOut : totalIn);
      const totalCol = 4 + SUMMARY_CARRIERS.length * block.width;
      for (let vi = 0; vi < totalV.length; vi++) put("Summary-movement", `${excelColumnName(totalCol + vi)}${row}`, totalV[vi]);
      if (block.width === 6) put("Summary-movement", `${excelColumnName(totalCol + 3)}${row}`, teu(totalIn));
    }

    for (let i = 0; i < 19; i++) {
      const carrier = CARRIER_ALIASES[SUMMARY_CARRIERS[i]] ?? SUMMARY_CARRIERS[i];
      const inC = sumCounts(monthly, carrier, ["inImport", "inOB", "inOnHire"]);
      const outC = sumCounts(monthly, carrier, ["outExport", "outRepo", "outFreeUse", "outOffHire"]);
      put("Summary-movement", `${excelColumnName(293 + i)}${23 + summaryMonth - 1}`, box(inC) + box(outC));
    }
  }

  // ── SUMMARY-Details sheet ────────────────────────────────────────────────
  const totalStock = { ...ZERO_COUNTS };
  for (const carrier of DETAILS_CARRIERS) {
    const latest = periodRecords.filter(r => r.carrier === carrier).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) for (const k of COUNT_KEYS) totalStock[k] += latest.stock[k];
  }
  const detailTotals = createMovementNumbers(periodRecords, undefined, totalStock);
  for (let i = 0; i < DETAILS_CARRIERS.length; i++) {
    const carrier = DETAILS_CARRIERS[i];
    const recs = periodRecords.filter(r => r.carrier === carrier);
    const last = [...recs].sort((a, b) => b.date.localeCompare(a.date))[0];
    const stock = last?.stock ?? { ...ZERO_COUNTS };
    const values = createMovementNumbers(recs, carrier, stock);
    for (let vi = 0; vi < values.length; vi++) put("SUMMARY-Details", `${excelColumnName(vi + 2)}${i + 8}`, values[vi]);
  }
  for (let i = 0; i < detailTotals.length; i++) put("SUMMARY-Details", `${excelColumnName(i + 2)}55`, detailTotals[i]);

  // ── Per-carrier sheets ────────────────────────────────────────────────────
  for (const carrier of TEMPLATE_CARRIERS) {
    const sheetPath = sheetPaths.get(carrier);
    if (!sheetPath) throw new Error(`Sheet "${carrier}" tidak ditemukan di template.`);
    const sheetXml = await zip.file(sheetPath)!.async("string");
    const dateRows = findDateRows(sheetXml);
    if (dateRows.length === 0) throw new Error(`Tanggal tidak ditemukan pada sheet "${carrier}".`);

    const carrierRecords = periodRecords.filter(r => r.carrier === carrier);
    const previousRecord = allRecords
      .filter(r => r.carrier === carrier && r.date < `${period}-01`)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const opening = previousRecord?.stock
      ?? carrierRecords.find(r => hasContainerCounts(r.openingStock))?.openingStock
      ?? carrierRecords[0]?.openingStock
      ?? allRecords.find(r => r.carrier === carrier)?.openingStock
      ?? { ...ZERO_COUNTS };

    const calendar = buildCalendarRecords(carrierRecords, carrier, period, opening);
    const calendarByDay = new Map(calendar.map(r => [Number(r.date.slice(-2)), r]));
    const latest = calendar[calendar.length - 1];

    for (let i = 0; i < dateRows.length; i++) {
      const row = dateRows[i];
      const day = i + 1;
      const dayDate = day <= daysInMonth(year, month)
        ? excelSerial(year, month, day)
        : excelSerial(year, month + 1, 1);
      put(carrier, `A${row}`, dayDate);
      const dayRecord = calendarByDay.get(day);
      const values = createMovementNumbers(
        dayRecord ? [dayRecord] : [],
        carrier,
        dayRecord?.stock ?? latest?.stock ?? opening,
      );
      for (let vi = 0; vi < values.length; vi++) put(carrier, `${excelColumnName(vi + 2)}${row}`, values[vi]);
    }
    const totalRow = Math.max(...dateRows) + 1;
    const carrierTotals = createMovementNumbers(carrierRecords, carrier, latest?.stock ?? opening);
    put(carrier, `A${totalRow}`, ` TOTAL MOVEMENT ${MONTHS[month - 1]}`);
    put(carrier, "AW4", `STOCK ${MONTHS[(month + 10) % 12]}`);
    for (let vi = 0; vi < carrierTotals.length; vi++) put(carrier, `${excelColumnName(vi + 2)}${totalRow}`, carrierTotals[vi]);
    for (let i = 0; i < COUNT_KEYS.length; i++) put(carrier, `${excelColumnName(i + 49)}6`, opening[COUNT_KEYS[i]]);
  }

  // ── Labels ────────────────────────────────────────────────────────────────
  put("SUMMARY-Details", "A3", `DAILY SUMMARY MOVEMENT ON ${MONTHS[month - 1]} ${year}`);
  put("SUMMARY-Details", "A55", ` TOTAL MOVEMENT ${MONTHS[month - 1]}`);
  for (const carrier of TEMPLATE_CARRIERS) put(carrier, "A3", `${carrier} PERIODE ${MONTHS[month - 1]} ${year}`);

  // ── Apply patches ─────────────────────────────────────────────────────────
  for (const [path, sheetChanges] of changes) {
    const file = zip.file(path);
    if (!file) throw new Error(`Worksheet template tidak ditemukan: ${path}`);
    zip.file(path, patchWorksheetXml(await file.async("string"), sheetChanges));
  }
  await updateChartCaches(zip, sheetPaths, changes, month);

  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return out;
}
