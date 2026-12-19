import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buf = await fs.readFile(path.join(__dirname,"public","templates","smrt-daily-movement-template.xlsx"));
const zip = await JSZip.loadAsync(buf);
const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");

// Find exact C34 and B34 cells
const c34 = xml.match(/<c\b[^>]*r="C34"[^>]*(?:\/|>[\s\S]*?<\/c)>/)?.[0];
const b34 = xml.match(/<c\b[^>]*r="B34"[^>]*(?:\/|>[\s\S]*?<\/c)>/)?.[0];
console.log("B34:", b34);
console.log("C34:", c34);

// Test regex match
const testB = /(<c\b[^>]*\br="B34"[^>]*)s="81"/.test(xml);
const testC = /(<c\b[^>]*\br="C34"[^>]*)s="82"/.test(xml);
console.log("B34 matches s=81 regex:", testB);
console.log("C34 matches s=82 regex:", testC);

// Check what style number C34 actually has
const c34style = c34?.match(/s="(\d+)"/)?.[1];
console.log("C34 actual style:", c34style);

// Check styles.xml to see what format s="82" and s="108" have
const stylesXml = await zip.file("xl/styles.xml").async("string");
const cellXfs = [...stylesXml.matchAll(/<xf\b([^>]*)(?:\/>|>[\s\S]*?<\/xf>)/g)];
const style82 = cellXfs[82];
const style106 = cellXfs[106];
const style108 = cellXfs[108];
console.log("\nStyle 82:", style82?.[0]?.slice(0,100));
console.log("Style 106:", style106?.[0]?.slice(0,100));
console.log("Style 108:", style108?.[0]?.slice(0,100));

// Check numFmtId for 82 and 108
const nf82 = style82?.[1]?.match(/numFmtId="(\d+)"/)?.[1];
const nf108 = style108?.[1]?.match(/numFmtId="(\d+)"/)?.[1];
console.log("\nnumFmtId style 82:", nf82, "(0=General, 14=date)");
console.log("numFmtId style 108:", nf108, "(0=General, 14=date)");
