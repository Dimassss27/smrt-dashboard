import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buf = await fs.readFile(path.join(__dirname, "public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file("xl/worksheets/sheet3.xml").async("string");

// Find row 4 entirely
const row4match = xml.match(/<row\b[^>]*\br="4"[^>]*>[\s\S]*?<\/row>/);
if (row4match) {
  const row4 = row4match[0];
  console.log("Row 4 length:", row4.length);
  
  // Find AW4 specifically  
  const aw4 = row4.match(/<c[^>]*r="AW4"[^>]*(?:\/>|>[\s\S]*?<\/c>)/);
  console.log("AW4 raw:", aw4?.[0]?.slice(0, 200));
  
  // Test if our cell regex matches AW4
  const testRegex = /<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const allCells = [];
  let m;
  while ((m = testRegex.exec(row4)) !== null) {
    const colRow = m[2] + m[3];
    if (m[2].startsWith("AW") || m[2].startsWith("AV") || m[2].startsWith("AX")) {
      allCells.push(colRow);
    }
  }
  console.log("Cells near AW matched by regex:", allCells);
  
  // Find ALL cells in row 4 that have AW
  const awCells = [...row4.matchAll(/r="(AW\d+)"/g)].map(m => m[1]);
  console.log("All AW refs in row 4:", awCells);
  
  // Check if AW4 has a formula
  const aw4Formula = row4.match(/<c[^>]*r="AW4"[^>]*>[\s\S]*?<\/c>/);
  if (aw4Formula) {
    console.log("AW4 has formula:", aw4Formula[0].includes("<f>"));
    console.log("AW4 full:", aw4Formula[0].slice(0, 500));
  }
}
