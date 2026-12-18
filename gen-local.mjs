/**
 * Generate Excel locally and save to Desktop for direct inspection
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

// Use buildMovementExcel from the lib
// Since TypeScript, use the compiled .next version via API
// Generate via API and save to file
const resp = await fetch("http://localhost:3000/api/daily-movement/export", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer kusCG-LjWuxjxi7sytgNw33RizSrpdq56MU5NZZxHtQ"
  },
  body: JSON.stringify({ period: "2026-12" })
});

if (!resp.ok) {
  console.log("Export API not available, trying email trigger...");
  // Alternative: get from email
  const r2 = await fetch("http://localhost:3000/api/daily-movement/email", {
    method: "POST", 
    headers: {"Content-Type":"application/json","Authorization":"Bearer kusCG-LjWuxjxi7sytgNw33RizSrpdq56MU5NZZxHtQ"},
    body: JSON.stringify({date:"2026-12-17"})
  });
  console.log("Email API:", await r2.json());
  
  // Can't get the buffer directly — build it here
  // We need to replicate buildMovementExcel inline since we can't import TS directly
  console.log("Building Excel inline...");
  
  // Import JSZip
  const JSZip = (await import("jszip")).default;
  
  // === INLINE patchWorksheetXml ===
  function makeCellXml(attrs, value) {
    const safe = attrs.replace(/\/\s*$/, "").replace(/\s+t="[^"]*"/g, "");
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return `<c${safe}><v>0</v></c>`;
      return `<c${safe}><v>${value}</v></c>`;
    }
    const text = String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    return `<c${safe} t="inlineStr"><is><t>${text}</t></is></c>`;
  }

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
    // Normalize self-closing rows FIRST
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
      if (!changedRows.has(row)) console.warn(`Row ${row} not patched in sheet`);
    }
    return result;
  }

  // Load template
  const templateBuf = await fs.readFile(path.join(__dirname,"public","templates","smrt-daily-movement-template.xlsx"));
  const zip = await JSZip.loadAsync(templateBuf);

  // Get sheet paths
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

  // Apply a MINIMAL patch to SITC only: just change A3 and A39
  const sitcPath = sheetPaths.get("SITC");
  const sitcXml = await zip.file(sitcPath).async("string");
  
  const changes = new Map([
    ["A3", "SITC PERIODE DECEMBER 2026"],
    ["A39", " TOTAL MOVEMENT DECEMBER"],
    ["B8", 46327],  // just one data cell
  ]);
  
  const patched = patchXml(sitcXml, changes);
  
  // Check row balance
  const openB = (patched.match(/<row\b/g)||[]).length;
  const closeB = (patched.match(/<\/row>/g)||[]).length;
  console.log(`SITC patched: ${openB} open rows, ${closeB} close rows, balanced: ${openB===closeB}`);
  
  // Check for any XML issues
  const nanV = (patched.match(/<v>NaN<\/v>/g)||[]).length;
  const infV = (patched.match(/<v>Infinity<\/v>/g)||[]).length;
  console.log(`NaN values: ${nanV}, Infinity values: ${infV}`);
  
  // Write patched XML back
  zip.file(sitcPath, patched);
  
  // Generate and save
  const out = await zip.generateAsync({type:"nodebuffer", compression:"DEFLATE"});
  const outPath = path.join("C:\\Users\\smart\\Desktop","test-sitc-only.xlsx");
  await fs.writeFile(outPath, out);
  console.log("Saved to Desktop:", outPath, "(", out.length, "bytes)");
  console.log("\nPlease open test-sitc-only.xlsx on Desktop and check if Excel shows error.");
}
