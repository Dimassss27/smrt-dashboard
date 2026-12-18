import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buf = await fs.readFile(path.join(__dirname, "public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file("xl/worksheets/sheet3.xml").async("string");
const row4 = xml.match(/<row\b[^>]*\br="4"[^>]*>[\s\S]*?<\/row>/)?.[0] ?? "";

console.log("=== Testing cell regex on row 4 ===");
const cellRegex = /<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
const matched = [];
let m;
while ((m = cellRegex.exec(row4)) !== null) {
  matched.push(m[2] + m[3]);
}
console.log("Matched cell addresses:", matched.length);
console.log("Includes AW4:", matched.includes("AW4"));

// Find where AW4 sits in the raw string
const aw4pos = row4.indexOf('r="AW4"');
const avpos = row4.indexOf('r="AV4"');
const axpos = row4.indexOf('r="AX4"');
console.log("\nPositions: AV4=", avpos, "AW4=", aw4pos, "AX4=", axpos);

// Get raw 300 chars around AW4
if (aw4pos >= 0) {
  const context = row4.slice(Math.max(0, aw4pos-50), aw4pos+150);
  console.log("\nContext around AW4:");
  console.log(JSON.stringify(context));
}

// Test regex on just the AW4 cell string
const aw4cell = '<c r="AW4" s="333" t="s"><v>196</v></c>';
const testMatch = aw4cell.match(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/);
console.log("\nTest regex on isolated AW4:", testMatch ? "MATCHES" : "NO MATCH");
console.log("Captured col:", testMatch?.[2], "row:", testMatch?.[3]);

// The issue might be: regex captures AV4 which extends to consume AW4's content
// Try finding what the regex captures right before AW4
const preAW = row4.slice(0, aw4pos);
const lastCellMatch = [...preAW.matchAll(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)].at(-1);
console.log("\nLast cell before AW4:", lastCellMatch?.[2]+lastCellMatch?.[3]);
console.log("Last cell end position:", lastCellMatch ? (lastCellMatch.index + lastCellMatch[0].length) : "n/a");
console.log("AW4 start position:", aw4pos - 3); // -3 for '<c '
