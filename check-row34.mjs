import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buf = await fs.readFile(path.join(__dirname,"public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");

// Get exact bytes around row 34 opening
const idx = xml.indexOf('r="34"');
console.log("Exact chars around r=34:");
console.log(JSON.stringify(xml.slice(idx-20, idx+80)));

// Test each regex variant
const variants = [
  /<row\b([^>]*)r="34"([^>]*)s="76"([^>]*)ht="12\.75"([^>]*)>/,
  /<row\b([^>]*)r="34"([^>]*)>/,
  /r="34"[^>]*s="76"/,
  /r="34"[^>]*ht="12\.75"/,
];
for (const v of variants) {
  console.log(`${v}: ${v.test(xml)}`);
}
