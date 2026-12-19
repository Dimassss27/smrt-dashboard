import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buf = await fs.readFile(path.join(__dirname,"public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
const ss = await zip.file("xl/sharedStrings.xml").async("string");
const entries = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => {
  const t = m[1].match(/<t[^>]*>([^<]*)<\/t>/); return t ? t[1] : "(complex)";
});

// Get all rows and their A/B/C column values
const rows = [...xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)];
console.log("Summary-movement row structure:");
for (const rm of rows) {
  const rowNum = Number(rm[1]);
  const body = rm[2];
  // Get A col value
  const aCell = body.match(/<c[^>]*r="A[^"]*"[^>]*>[\s\S]*?<v>(\d+)<\/v>[\s\S]*?<\/c>/);
  const bCell = body.match(/<c[^>]*r="B[^"]*"[^>]*>[\s\S]*?<v>(\d+)<\/v>[\s\S]*?<\/c>/);
  const cCell = body.match(/<c[^>]*r="C[^"]*"[^>]*>[\s\S]*?<v>(\d+(?:\.\d+)?)<\/v>[\s\S]*?<\/c>/);
  
  const aVal = aCell ? (aCell[1].length > 10 ? entries[Number(aCell[1])] ?? aCell[1] : aCell[1]) : "";
  const bVal = bCell ? bCell[1] : "";
  const cVal = cCell ? cCell[1] : "";
  
  if (rowNum >= 19 && rowNum <= 100) {
    console.log(`  Row ${rowNum}: A="${aVal}" B=${bVal} C=${cVal}`);
  }
}
