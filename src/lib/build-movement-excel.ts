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
  { firstData: 23, lastData: 34, width: 6, inFields: ["inImport"] as MovementField[], outFields: ["outExport"] as MovementField[] },
  { firstData: 39, lastData: 50, width: 6, inFields: ["inOB"] as MovementField[], outFields: ["outRepo"] as MovementField[] },
  { firstData: 55, lastData: 66, width: 6, inFields: ["inOnHire"] as MovementField[], outFields: ["outOffHire"] as MovementField[] },
  { firstData: 70, lastData: 81, width: 3, inFields: [] as MovementField[], outFields: ["outFreeUse"] as MovementField[] },
  { firstData: 86, lastData: 97, width: 6, inFields: ["inImport", "inOB", "inOnHire"] as MovementField[], outFields: ["outExport", "outRepo", "outFreeUse", "outOffHire"] as MovementField[] },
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

async function applySummaryMonthFill(zip: JSZip): Promise<void> {
  const stylesFile = zip.file("xl/styles.xml");
  if (!stylesFile) throw new Error("Style workbook tidak ditemukan.");
  const stylesXml = await stylesFile.async("string");
  const cellXfsMatch = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  if (!cellXfsMatch) throw new Error("Cell styles workbook tidak valid.");

  let styleIndex = 0;
  const updatedCellXfs = cellXfsMatch[1].replace(/<xf\b[^>]*\/?>/g, (style) => {
    const currentIndex = styleIndex++;
    if (currentIndex !== 107 && currentIndex !== 108) return style;
    const withBlueFill = style.replace(/\bfillId="\d+"/, 'fillId="3"');
    if (/\bapplyFill="[^"]*"/.test(withBlueFill)) {
      return withBlueFill.replace(/\bapplyFill="[^"]*"/, 'applyFill="1"');
    }
    return withBlueFill.endsWith("/>")
      ? `${withBlueFill.slice(0, -2)} applyFill="1"/>`
      : `${withBlueFill.slice(0, -1)} applyFill="1">`;
  });

  zip.file("xl/styles.xml", stylesXml.replace(cellXfsMatch[1], updatedCellXfs));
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

function patchWorksheetXml(xml: string, changes: Map<string, string | number>, inheritMissingStyles = false): string {
  const rowChanges = new Map<number, Map<string, string | number>>();
  for (const [address, value] of changes) {
    const match = address.match(/^([A-Z]+)(\d+)$/);
    if (!match) throw new Error(`Cell Excel tidak valid: ${address}`);
    const row = Number(match[2]);
    const values = rowChanges.get(row) ?? new Map<string, string | number>();
    values.set(address, value);
    rowChanges.set(row, values);
  }

  // Step 1: Normalize self-closing rows → open+close form
  let sourceXml = xml.replace(/<row\b([^>]*)\/>/g, (_, attrs) => `<row${attrs}></row>`);

  // Step 2: Inject blank rows for new row numbers
  const existingRows = new Set([...sourceXml.matchAll(/<row\b[^>]*\br="(\d+)"/g)].map(m => Number(m[1])));
  const newRowsHtml: string[] = [];
  for (const row of [...rowChanges.keys()].sort((a, b) => a - b)) {
    if (existingRows.has(row)) continue;
    newRowsHtml.push(`<row r="${row}"></row>`);
    existingRows.add(row);
  }
  if (newRowsHtml.length > 0 && sourceXml.includes("</sheetData>")) {
    sourceXml = sourceXml.replace("</sheetData>", `${newRowsHtml.join("")}</sheetData>`);
  }

  // Step 3: Update dimension
  const dimension = sourceXml.match(/<dimension\b[^>]*\bref="([^"]+)"/);
  if (dimension) {
    const endRow = Number(dimension[1].split(":").at(-1)?.match(/\d+$/)?.[0] ?? 0);
    const requiredEndRow = Math.max(endRow, ...rowChanges.keys());
    if (requiredEndRow > endRow) {
      sourceXml = sourceXml.replace(dimension[0], dimension[0].replace(/\d+(?=")/, String(requiredEndRow)));
    }
  }

  // Step 4: For each row that needs patching, replace the entire row content
  const changedRows = new Set<number>();
  const result = sourceXml.replace(/(<row\b[^>]*\br="(\d+)"[^>]*>)([\s\S]*?)(<\/row>)/g, (_, opening, rowText, body, closing) => {
    const rowNumber = Number(rowText);
    const values = rowChanges.get(rowNumber);
    if (!values) return _;
    changedRows.add(rowNumber);

    // Parse ALL existing cells from body using a single linear scan
    // to avoid overlap between self-closing and open/close regex patterns
    const existingCells = new Map<string, { column: number; xml: string }>();
    let pos = 0;
    while (pos < body.length) {
      // Find next <c opening
      const cStart = body.indexOf("<c", pos);
      if (cStart < 0) break;
      // Check it's actually a cell tag (followed by space, > or /)
      const nextCh = body[cStart + 2];
      if (nextCh !== " " && nextCh !== ">" && nextCh !== "/") { pos = cStart + 1; continue; }
      // Find end of opening tag
      const tagEnd = body.indexOf(">", cStart);
      if (tagEnd < 0) break;
      const isSelfClosing = body[tagEnd - 1] === "/";
      const openTag = body.slice(cStart, tagEnd + 1);
      const attrs = isSelfClosing ? openTag.slice(2, -2) : openTag.slice(2, -1);
      const rMatch = attrs.match(/\br="([A-Z]+)(\d+)"/);
      if (!rMatch) { pos = tagEnd + 1; continue; }
      const address = `${rMatch[1]}${rMatch[2]}`;
      const col = rMatch[1].split("").reduce((t: number, l: string) => t * 26 + l.charCodeAt(0) - 64, 0);
      let cellXml: string;
      if (isSelfClosing) {
        cellXml = openTag;
        pos = tagEnd + 1;
      } else {
        const closeTag = "</c>";
        const closePos = body.indexOf(closeTag, tagEnd);
        if (closePos < 0) { pos = tagEnd + 1; continue; }
        cellXml = body.slice(cStart, closePos + closeTag.length);
        pos = closePos + closeTag.length;
      }
      const override = values.get(address);
      existingCells.set(address, {
        column: col,
        xml: override !== undefined ? makeCellXml(attrs, override) : cellXml,
      });
    }

    // Add cells from values that don't exist in this row
    for (const [address, value] of values) {
      if (existingCells.has(address)) continue;
      const columnName = address.match(/^[A-Z]+/)![0];
      const col = columnName.split("").reduce((t: number, l: string) => t * 26 + l.charCodeAt(0) - 64, 0);
      let inheritedStyle = "";
      if (inheritMissingStyles && rowNumber > 1) {
        const previousRowNumber = rowNumber - 1;
        const previousRow = sourceXml.match(new RegExp(`<row\\b[^>]*\\br="${previousRowNumber}"[^>]*>([\\s\\S]*?)<\\/row>`))?.[1];
        const previousCell = previousRow?.match(new RegExp(`<c\\b[^>]*\\br="${columnName}${previousRowNumber}"[^>]*\\/?\\s*>`))?.[0];
        inheritedStyle = previousCell?.match(/\bs="[^"]+"/)?.[0] ?? "";
      }
      existingCells.set(address, {
        column: col,
        xml: makeCellXml(` r="${address}"${inheritedStyle ? ` ${inheritedStyle}` : ""}`, value),
      });
    }

    // Sort by column and join
    const ordered = [...existingCells.values()]
      .sort((a, b) => a.column - b.column)
      .map(c => c.xml)
      .join("");

    return `${opening}${ordered}${closing}`;
  });

  for (const row of rowChanges.keys()) {
    if (!changedRows.has(row)) {
      console.warn(`[patchWorksheetXml] Row ${row} not found during patch, skipping.`);
    }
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
  for (const [filePath, file] of Object.entries(zip.files)) {
    if (!/^xl\/charts\/chart\d+\.xml$/.test(filePath) || file.dir) continue;
    try {
      const chart = await file.async("string");
      // Only update formula references — do NOT touch numRef cache data
      // Modifying numRef pt values can produce invalid XML if the formula
      // range doesn't match the cached point count
      const updated = chart.replace(/<c:f>([^<]*)<\/c:f>/g, (formulaXml, formula: string) => {
        if (!/^(?:'Summary-movement'|Summary-movement)!/.test(formula)) return formulaXml;
        const remapped = formula.replace(/(\$?)(33|49|65|80|96)(?=:|$)/g, (_m: string, abs: string, row: string) =>
          `${abs}${sourceRows.get(Number(row)) ?? row}`);
        return `<c:f>${remapped}</c:f>`;
      });
      zip.file(filePath, updated);
    } catch {
      // Skip chart update on error — better than corrupting the file
    }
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

    for (const block of SUMMARY_BLOCKS) {
      const row = block.firstData + summaryMonth - 1;
      if (row > block.lastData) continue;

      // For completed months: use last day of month
      // For current month: use latest date with actual movement data
      const isCurrentMonth = year === today.getFullYear() && summaryMonth === today.getMonth() + 1;
      let displayDate: string;
      if (isCurrentMonth) {
        // Find latest date that has any movement
        const movFields: MovementField[] = ["inImport", "inOB", "inOnHire", "outExport", "outRepo", "outFreeUse", "outOffHire"];
        const latestWithData = monthly.reduce(
          (latest, r) => movFields.some(f => COUNT_KEYS.some(k => r[f][k] !== 0)) && r.date > latest ? r.date : latest,
          "",
        );
        const latestDay = latestWithData
          ? Number(latestWithData.slice(-2))
          : daysInMonth(year, summaryMonth);
        // Format as "DD-MMM-YY" string so Excel always shows it as text date
        const moAbbr = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][summaryMonth - 1];
        displayDate = `${String(latestDay).padStart(2,"0")}-${moAbbr}-${String(year).slice(-2)}`;
      } else {
        // Last day of month as "DD-MMM-YY"
        const lastDay = daysInMonth(year, summaryMonth);
        const moAbbr = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][summaryMonth - 1];
        displayDate = `${String(lastDay).padStart(2,"0")}-${moAbbr}-${String(year).slice(-2)}`;
      }

      put("Summary-movement", `B${row}`, year);
      put("Summary-movement", `C${row}`, displayDate);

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

    if (summaryMonth <= 11) {
      for (let i = 0; i < 19; i++) {
        const carrier = CARRIER_ALIASES[SUMMARY_CARRIERS[i]] ?? SUMMARY_CARRIERS[i];
        const inC = sumCounts(monthly, carrier, ["inImport", "inOB", "inOnHire"]);
        const outC = sumCounts(monthly, carrier, ["outExport", "outRepo", "outFreeUse", "outOffHire"]);
        put("Summary-movement", `${excelColumnName(293 + i)}${23 + summaryMonth - 1}`, box(inC) + box(outC));
      }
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
  // Pre-fix Summary-movement: fix styles for December rows so they look like
  // the active month rows (blue background, borders) instead of blank rows
  const summaryFilePath = sheetPaths.get("Summary-movement");
  if (summaryFilePath) {
    const summaryFile = zip.file(summaryFilePath);
    if (summaryFile) {
      let sx = await summaryFile.async("string");

      // Fix cell styles: B blank (s="81") → year style (s="106"), C blank (s="82") → date style (s="108")
      sx = sx.replace(/(<c\b[^>]*\br="B\d+"[^>]*)s="81"/g, '$1s="106"');
      sx = sx.replace(/(<c\b[^>]*\br="C\d+"[^>]*)s="82"/g, '$1s="108"');

      // Fix cell AND row styles for December rows so they match the active-month rows
      // Mapping derived from template: blank_style → real_style per block
      const blockStyleFixes: Array<{
        decRow: number;
        rowTag: string;
        styleMap: Record<string, string>;
      }> = [
        {
          decRow: 34,
          rowTag: '<row r="34" spans="2:311" s="76" customFormat="1" ht="13.5" thickBot="1">',
          styleMap: { "81": "170", "82": "170", "83": "170", "88": "172", "92": "170" },
        },
        {
          decRow: 50,
          rowTag: '<row r="50" spans="2:289" s="78" customFormat="1" ht="15.75" thickBot="1">',
          styleMap: { "81": "106", "82": "107", "83": "84", "86": "84" },
        },
        {
          decRow: 66,
          rowTag: '<row r="66" spans="2:289" s="78" customFormat="1" ht="15.75" thickBot="1">',
          styleMap: { "86": "85" },
        },
        {
          decRow: 81,
          rowTag: '<row r="81" spans="2:294" s="78" customFormat="1" ht="15.75" thickBot="1">',
          styleMap: { "86": "84" },
        },
        {
          decRow: 97,
          rowTag: '<row r="97" spans="2:294" s="78" customFormat="1" ht="15.75" thickBot="1">',
          styleMap: {},
        },
      ];

      for (const { decRow, rowTag, styleMap } of blockStyleFixes) {
        // 1. Fix row opening tag
        sx = sx.replace(new RegExp(`<row\\b[^>]*\\br="${decRow}"[^>]*>`), rowTag);
        // If row doesn't exist, inject before </sheetData>
        if (!sx.includes(`r="${decRow}"`)) {
          sx = sx.replace("</sheetData>", `${rowTag}</row></sheetData>`);
        }

        // 2. Fix cell styles within this row
        // Replace cells in row decRow: s="XX" → s="YY" using styleMap
        sx = sx.replace(
          new RegExp(`(${rowTag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?<\\/row>)`),
          (rowContent) => {
            let fixed = rowContent;
            for (const [from, to] of Object.entries(styleMap)) {
              fixed = fixed.replace(new RegExp(`s="${from}"`, "g"), `s="${to}"`);
            }
            return fixed;
          },
        );
      }

      zip.file(summaryFilePath, sx);
    }
  }

  for (const [filePath, sheetChanges] of changes) {
    const file = zip.file(filePath);
    if (!file) throw new Error(`Worksheet template tidak ditemukan: ${filePath}`);
    zip.file(filePath, patchWorksheetXml(await file.async("string"), sheetChanges, filePath === summaryFilePath));
  }

  await applySummaryMonthFill(zip);

  // Remove calcChain.xml — it caches formula calculation order and becomes
  // invalid after we patch cell values. Excel will rebuild it on first open.
  zip.remove("xl/calcChain.xml");

  // Note: chart cache update disabled — modifying chart XML causes Excel to
  // flag carrier worksheets as corrupt. Charts still work from worksheet data.
  // await updateChartCaches(zip, sheetPaths, changes, month);

  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return out;
}
