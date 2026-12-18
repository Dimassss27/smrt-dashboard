/**
 * Verify: does new patchXml correctly handle self-closing cells like AV4?
 */
import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buf = await fs.readFile(path.join(__dirname, "public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file("xl/worksheets/sheet3.xml").async("string");

function makeCellXml(attrs, value) {
  const safe = attrs.replace(/\/\s*$/, "").replace(/\s+t="[^"]*"/g, "");
  if (typeof value === "number") return `<c${safe}><v>${value}</v></c>`;
  const text = String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  return `<c${safe} t="inlineStr"><is><t>${text}</t></is></c>`;
}

function patchXmlNew(xml, changes) {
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

    const existingCells = new Map();
    
    // Match self-closing cells: <c .../> — use non-greedy but stop before />
    for (const m of body.matchAll(/<c\b([^/]*(?:\/(?!>)[^/]*)*)\/>/g)) {
      const rMatch = m[1].match(/\br="([A-Z]+)(\d+)"/);
      if (!rMatch) continue;
      const addr = `${rMatch[1]}${rMatch[2]}`;
      const col = rMatch[1].split("").reduce((t,l)=>t*26+l.charCodeAt(0)-64,0);
      const override = vals.get(addr);
      existingCells.set(addr, {col, xml: override!==undefined ? makeCellXml(m[1],override) : m[0]});
    }
    
    // Match open/close cells: <c ...>...</c>
    for (const m of body.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const rMatch = m[1].match(/\br="([A-Z]+)(\d+)"/);
      if (!rMatch) continue;
      const addr = `${rMatch[1]}${rMatch[2]}`;
      const col = rMatch[1].split("").reduce((t,l)=>t*26+l.charCodeAt(0)-64,0);
      const override = vals.get(addr);
      existingCells.set(addr, {col, xml: override!==undefined ? makeCellXml(m[1],override) : `<c${m[1]}>${m[2]}</c>`});
    }
    
    // Add new cells
    for (const [addr, v] of vals) {
      if (existingCells.has(addr)) continue;
      const colName = addr.match(/^[A-Z]+/)[0];
      const col = colName.split("").reduce((t,l)=>t*26+l.charCodeAt(0)-64,0);
      existingCells.set(addr, {col, xml: makeCellXml(` r="${addr}"`,v)});
    }
    
    const ordered = [...existingCells.values()].sort((a,b)=>a.col-b.col).map(c=>c.xml).join("");
    return `${opening}${ordered}${closing}`;
  });
  return result;
}

// Apply changes with AW4 override
const changes = new Map([
  ["AW4", "STOCK NOVEMBER"],
  ["A3", "SITC PERIODE DECEMBER 2026"],
  ["A39", " TOTAL MOVEMENT DECEMBER"],
  ["B8", 46327],
]);

const patched = patchXmlNew(xml, changes);

// Check for duplicate AW4
const row4 = patched.match(/<row\b[^>]*\br="4"[^>]*>[\s\S]*?<\/row>/)?.[0] ?? "";
const aw4refs = [...row4.matchAll(/r="AW4"/g)];
console.log("AW4 occurrences in row 4:", aw4refs.length, aw4refs.length === 1 ? "✓ OK" : "✗ DUPLICATE!");

// Check AW4 value
const aw4cell = row4.match(/<c[^>]*r="AW4"[^>]*>[\s\S]*?<\/c>/)?.[0];
console.log("AW4 new content:", aw4cell?.slice(0,100));

// Full row balance
const openR = (patched.match(/<row\b/g)||[]).length;
const closeR = (patched.match(/<\/row>/g)||[]).length;
console.log(`Row balance: ${openR}/${closeR} ${openR===closeR?"✓":"✗"}`);

// Duplicate check all rows
let dups = 0;
for (const rm of patched.matchAll(/(<row\b[^>]*\br="(\d+)"[^>]*>)([\s\S]*?)(<\/row>)/g)) {
  const addrs = [...rm[3].matchAll(/r="([A-Z]+\d+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const a of addrs) { if (seen.has(a)) { dups++; console.log(`DUP: ${a} in row ${rm[2]}`); } seen.add(a); }
}
console.log(`Total duplicate cells: ${dups} ${dups===0?"✓":"✗"}`);
