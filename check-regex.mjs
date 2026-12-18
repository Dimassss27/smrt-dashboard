/**
 * Test patchWorksheetXml on SITC with ALL real changes (same as buildMovementExcel does)
 * and check for XML corruption
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { PrismaClient } from "@prisma/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const prisma = new PrismaClient();
const rawRows = await prisma.dailyMovement.findMany({ orderBy: [{date:"asc"},{carrier:"asc"}] });
await prisma.$disconnect();

const ZERO = {"20":0,"40GP":0,"40HC":0,"40HR":0,"45":0};
const KEYS = ["20","40GP","40HC","40HR","45"];
const j = v => v && typeof v==="object" ? Object.fromEntries(KEYS.map(k=>[k,typeof v[k]==="number"?v[k]:0])) : {...ZERO};
const all = rawRows.map(r => ({id:`${r.carrier}-${r.date}`,date:r.date,carrier:r.carrier,
  inImport:j(r.inImport),inOB:j(r.inOB),inOnHire:j(r.inOnHire),
  outExport:j(r.outExport),outRepo:j(r.outRepo),outFreeUse:j(r.outFreeUse),outOffHire:j(r.outOffHire),
  stock:j(r.stock),openingStock:j(r.openingStock)}));

const period = "2026-12";
const periodRecs = all.filter(r => r.date.startsWith(period));

function makeCellXml(attrs, value) {
  const safe = attrs.replace(/\/\s*$/, "").replace(/\s+t="[^"]*"/g, "");
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return `<c${safe}><v>0</v></c>`;
    return `<c${safe}><v>${value}</v></c>`;
  }
  const text = String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  return `<c${safe} t="inlineStr"><is><t>${text}</t></is></c>`;
}

function excelColumnName(col) {
  let v=col,n="";
  while(v>0){const r=(v-1)%26;n=String.fromCharCode(65+r)+n;v=Math.floor((v-1)/26);}
  return n;
}
function excelSerial(year,month,day){return Math.floor(Date.UTC(year,month-1,day)/86400000)+25569;}
function daysInMonth(year,month){return new Date(year,month,0).getDate();}

function patchXml(xml, changes) {
  const rowChanges = new Map();
  for (const [addr, val] of changes) {
    const m = addr.match(/^([A-Z]+)(\d+)$/);
    if (!m) continue;
    const row = Number(m[2]);
    const vals = rowChanges.get(row) ?? new Map();
    vals.set(addr, val);
    rowChanges.set(row, vals);
  }
  let src = xml.replace(/<row\b([^>]*)\/>/g, (_, attrs) => `<row${attrs}></row>`);
  const existing = new Set([...src.matchAll(/<row\b[^>]*\br="(\d+)"/g)].map(m => Number(m[1])));
  const newRows = [];
  for (const row of [...rowChanges.keys()].sort((a,b)=>a-b)) {
    if (existing.has(row)) continue;
    newRows.push(`<row r="${row}"></row>`);
    existing.add(row);
  }
  if (newRows.length && src.includes("</sheetData>"))
    src = src.replace("</sheetData>", `${newRows.join("")}</sheetData>`);
  const dim = src.match(/<dimension\b[^>]*\bref="([^"]+)"/);
  if (dim) {
    const endRow = Number(dim[1].split(":").at(-1)?.match(/\d+$/)?.[0] ?? 0);
    const need = Math.max(endRow, ...rowChanges.keys());
    if (need > endRow) src = src.replace(dim[0], dim[0].replace(/\d+(?=")/, String(need)));
  }
  const changedRows = new Set();
  const result = src.replace(/(<row\b[^>]*\br="(\d+)"[^>]*>)([\s\S]*?)(<\/row>)/g, (_, opening, rowText, body, closing) => {
    const rowNum = Number(rowText);
    const vals = rowChanges.get(rowNum);
    if (!vals) return _;
    changedRows.add(rowNum);
    const cells = new Map();
    const rest = body.replace(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g, (_c, attrs, colName, cellRow) => {
      const addr = `${colName}${cellRow}`;
      const col = colName.split("").reduce((t,l)=>t*26+l.charCodeAt(0)-64,0);
      const v = vals.get(addr);
      cells.set(addr, {col, xml: v===undefined ? _c : makeCellXml(attrs,v)});
      return "";
    });
    for (const [addr, v] of vals) {
      if (cells.has(addr)) continue;
      const colName = addr.match(/^[A-Z]+/)[0];
      const col = colName.split("").reduce((t,l)=>t*26+l.charCodeAt(0)-64,0);
      cells.set(addr, {col, xml: makeCellXml(` r="${addr}"`,v)});
    }
    const ordered = [...cells.values()].sort((a,b)=>a.col-b.col).map(c=>c.xml).join("");
    return `${opening}${ordered}${rest}${closing}`;
  });
  for (const row of rowChanges.keys()) {
    if (!changedRows.has(row)) console.warn(`WARN: Row ${row} not patched`);
  }
  return result;
}

// Load template
const templateBuf = await fs.readFile(path.join(__dirname,"public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(templateBuf);
const wbXml = await zip.file("xl/workbook.xml").async("string");
const relsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
const targets = new Map();
for (const m of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
  const id = m[1].match(/\bId="([^"]+)"/)?.[1];
  const tgt = m[1].match(/\bTarget="([^"]+)"/)?.[1];
  if (id && tgt) targets.set(id, (tgt.startsWith("/")?tgt.slice(1):`xl/${tgt}`).replace(/\\/g,"/"));
}
const sheetPaths = new Map();
for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
  const name = m[1].match(/\bname="([^"]+)"/)?.[1];
  const rId = m[1].match(/\br:id="([^"]+)"/)?.[1];
  if (name && rId && targets.get(rId)) sheetPaths.set(name, targets.get(rId));
}

// Build ALL changes for SITC (exactly as buildMovementExcel does)
const year = 2026, month = 12;
const carrier = "SITC";
const sheetPath = sheetPaths.get(carrier);
const sheetXml = await zip.file(sheetPath).async("string");

// Find date rows
const dateRows = [];
for (const rm of sheetXml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
  const row = Number(rm[1]);
  const cell = rm[2].match(new RegExp(`<c\\b[^>]*\\br="A${row}"[^>]*>[\\s\\S]*?<v>(\\d+(?:\\.\\d+)?)<\\/v>[\\s\\S]*?<\\/c>`));
  if (!cell) continue;
  const serial = Number(cell[1]);
  if (serial >= 40000 && serial <= 60000) dateRows.push(row);
}
console.log(`SITC date rows: ${dateRows.length} (rows ${dateRows[0]}-${dateRows[dateRows.length-1]})`);

// Build changes map
const changes = new Map();
const put = (addr, value) => changes.set(addr, value);

// A3: title
put("A3", `${carrier} PERIODE DECEMBER ${year}`);
// AW4: stock label  
put("AW4", "STOCK NOVEMBER");
// Opening stock (cols 49-53, row 6)
put("AW6", 0); put("AX6", 0); put("AY6", 0); put("AZ6", 0); put("BA6", 0);

// Data rows 8-38 (31 days)
const MONTHS = ["JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE","JULY","AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"];
const carrierRecs = periodRecs.filter(r => r.carrier === carrier);
console.log(`SITC records for ${period}: ${carrierRecs.length}`);

for (let i = 0; i < dateRows.length; i++) {
  const row = dateRows[i];
  const day = i + 1;
  const dayDate = day <= daysInMonth(year, month) ? excelSerial(year, month, day) : excelSerial(year, month+1, 1);
  put(`A${row}`, dayDate);
  // Write 47 numeric values (cols B through AV)
  for (let vi = 0; vi < 47; vi++) put(`${excelColumnName(vi+2)}${row}`, 0);
}

// Total row (row 39)
const totalRow = Math.max(...dateRows) + 1;
put(`A${totalRow}`, ` TOTAL MOVEMENT ${MONTHS[month-1]}`);
for (let vi = 0; vi < 47; vi++) put(`${excelColumnName(vi+2)}${totalRow}`, 0);

console.log(`Total changes: ${changes.size}`);
console.log(`Rows to change: ${new Set([...changes.keys()].map(a => a.match(/\d+$/)?.[0])).size}`);

// Apply patch
const patched = patchXml(sheetXml, changes);

// Validate
const openRows = (patched.match(/<row\b/g)||[]).length;
const closeRows = (patched.match(/<\/row>/g)||[]).length;
console.log(`\nRow tags: ${openRows} open, ${closeRows} close, balanced: ${openRows===closeRows}`);

const openCells = (patched.match(/<c\b/g)||[]).length;
const closeCells = (patched.match(/<\/c>/g)||[]).length;
const selfCloseCells = (patched.match(/<c\b[^>]*\/>/g)||[]).length;
console.log(`Cell tags: ${openCells} open, ${closeCells} close+${selfCloseCells} self-close`);

// Check for malformed cells (cells with no r attribute)
const noR = [...patched.matchAll(/<c\b([^>]*)>/g)].filter(m => !m[1].includes(' r="'));
console.log(`Cells without r attribute: ${noR.length}`);
if (noR.length > 0) console.log("First bad cell:", noR[0][0]);

// Check for duplicate cell addresses in any row
let dupCount = 0;
for (const rm of patched.matchAll(/(<row\b[^>]*\br="(\d+)"[^>]*>)([\s\S]*?)(<\/row>)/g)) {
  const rowNum = rm[2];
  const body = rm[3];
  const addrs = [...body.matchAll(/r="([A-Z]+\d+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const addr of addrs) {
    if (seen.has(addr)) { dupCount++; console.log(`DUPLICATE cell ${addr} in row ${rowNum}`); }
    seen.add(addr);
  }
}
console.log(`Duplicate cell addresses: ${dupCount}`);

// Save for manual inspection
zip.file(sheetPath, patched);
const out = await zip.generateAsync({type:"nodebuffer", compression:"DEFLATE"});
const outPath = path.join("C:\\Users\\smart\\Desktop","test-sitc-full.xlsx");
await fs.writeFile(outPath, out);
console.log(`\nSaved: ${outPath} (${out.length} bytes)`);
console.log("Open this file in Excel to check for errors.");
