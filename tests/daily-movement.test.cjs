const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const XLSX = require("xlsx");

const root = path.resolve(__dirname, "..");

function loadTypescript(relativePath, imports, extra = "") {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, "utf8") + extra;
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const originalRequire = loaded.require.bind(loaded);
  loaded.require = name => Object.hasOwn(imports, name) ? imports[name] : originalRequire(name);
  loaded._compile(js, filename);
  return loaded.exports;
}

const types = loadTypescript("src/types/index.ts", {});
const client = loadTypescript(
  "src/app/dashboard/equipment/daily-movement/_client.tsx",
  { "@/types": types },
  "\nexport { parseHTRFile, calculateStockRecords, buildTableRows, buildCalendarRecords };",
);

function database() {
  let rows = new Map();
  let unavailable = false;
  const prisma = {
    dailyMovement: {
      upsert: args => args,
      findMany: async () => {
        if (unavailable) throw new Error("database unavailable");
        return [...rows.values()];
      },
    },
    $transaction: async operations => {
      if (unavailable) throw new Error("database unavailable");
      const next = new Map(rows);
      for (const operation of operations) {
        const key = `${operation.where.date_carrier.date}|${operation.where.date_carrier.carrier}`;
        const previous = next.get(key);
        next.set(key, previous ? { ...previous, ...operation.update } : { ...operation.create, id: next.size + 1 });
      }
      rows = next;
    },
  };
  return {
    prisma,
    fail: () => { unavailable = true; },
  };
}

const zero = { "20": 0, "40GP": 0, "40HC": 0, "40HR": 0, "45": 0 };
const counts = () => ({
  inImport: { ...zero }, inOB: { ...zero }, inOnHire: { ...zero },
  outExport: { ...zero }, outRepo: { ...zero }, outFreeUse: { ...zero }, outOffHire: { ...zero },
});
const request = items => new Request("http://localhost/api/daily-movement", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(items),
});

test("HTR parser maps OUT columns and codes without using Dtm In", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Customer Code", "Size & Type", "Dtm In", "Dtm Out", "Act Out"],
    ["SLL", "20GP", 46340, 46343, "FRE"],
    ["LXPI", "40HC", 46340, 46343, "RPO"],
    ["SIT", "40HR", 46340, 46343, "EX"],
  ]);
  const records = client.parseHTRFile(sheet);
  assert.equal(records.length, 3);
  assert.ok(records.every(item => item.record.date === "2026-11-17"));
  assert.equal(records.find(item => item.record.carrier === "SAFETRANS").record.outFreeUse["20"], 1);
  assert.equal(records.find(item => item.record.carrier === "LX").record.outRepo["40HC"], 1);
  assert.equal(records.find(item => item.record.carrier === "SITC").record.outExport["40HR"], 1);
});

test("sample IN and OUT totals match the supplied spreadsheets when available", t => {
  const input = path.join(root, "Report Analysis Daily In_20261118 (1).xls");
  const output = path.join(root, "Report Analysis Daily Out_20261118 (4).xls");
  if (!fs.existsSync(input) || !fs.existsSync(output)) return t.skip("sample spreadsheets are not present");
  const read = filename => {
    const workbook = XLSX.readFile(filename);
    return client.parseHTRFile(workbook.Sheets[workbook.SheetNames[0]]);
  };
  const sum = (records, field) => records.reduce(
    (total, item) => total + Object.values(item.record[field]).reduce((a, b) => a + b, 0), 0,
  );
  const incoming = read(input);
  const outgoing = read(output);
  assert.equal(sum(incoming, "inImport"), 266);
  assert.equal(sum(outgoing, "outExport"), 119);
  assert.equal(sum(outgoing, "outRepo"), 128);
  assert.equal(sum(outgoing, "outFreeUse"), 59);
});

test("save, reload, repeat and opposite directions preserve data", async () => {
  const db = database();
  const api = loadTypescript("src/app/api/daily-movement/route.ts", { "@/types": types, "@/lib/prisma": db });
  const incoming = counts();
  incoming.inImport["20"] = 4;
  const outgoing = counts();
  outgoing.outRepo["40HC"] = 3;
  const base = { date: "2026-11-17", carrier: "SITC", openingStock: null };
  assert.equal((await api.POST(request([{ ...base, directions: ["in"], counts: incoming }]))).status, 200);
  assert.equal((await api.POST(request([{ ...base, directions: ["out"], counts: outgoing }]))).status, 200);
  assert.equal((await api.POST(request([{ ...base, directions: ["out"], counts: outgoing }]))).status, 200);
  let result = await (await api.GET()).json();
  assert.equal(result.movements.length, 1);
  assert.equal(result.movements[0].inImport["20"], 4);
  assert.equal(result.movements[0].outRepo["40HC"], 3);

  const opening = { ...zero, "20": 100 };
  await api.POST(request([{ ...base, openingStock: opening, directions: ["in"], counts: incoming }]));
  await api.POST(request([{ ...base, directions: ["out"], counts: outgoing }]));
  result = await (await api.GET()).json();
  assert.equal(result.movements[0].openingStock["20"], 100);
});

test("stock carries across months and the monthly Excel calendar", () => {
  const movement = (date, in20, out20, opening20) => ({
    id: `SITC-${date}`, date, carrier: "SITC",
    ...counts(), stock: { ...zero }, openingStock: { ...zero, "20": opening20 },
    inImport: { ...zero, "20": in20 }, outExport: { ...zero, "20": out20 },
  });
  const records = client.calculateStockRecords([
    movement("2026-10-31", 5, 0, 100),
    movement("2026-11-01", 0, 3, 0),
  ]);
  const rows = client.buildTableRows(records);
  assert.equal(rows[0].stock["20"], 105);
  assert.equal(rows[1].stock["20"], 102);
  const november = client.buildCalendarRecords([records[1]], "SITC", "2026-11", records[0].stock);
  assert.equal(november[0].stock["20"], 102);
  assert.equal(november[29].stock["20"], 102);
});

test("invalid uploads and database failures are not reported as saved", async () => {
  const db = database();
  const api = loadTypescript("src/app/api/daily-movement/route.ts", { "@/types": types, "@/lib/prisma": db });
  const item = { date: "2026-11-31", carrier: "SITC", openingStock: null, directions: ["out"], counts: counts() };
  assert.equal((await api.POST(request([item]))).status, 400);
  assert.equal((await api.POST(request([{ ...item, date: "2026-11-17" }, { ...item, date: "2026-11-17" }]))).status, 400);
  db.fail();
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal((await api.POST(request([{ ...item, date: "2026-11-17" }]))).status, 503);
    assert.equal((await api.GET()).status, 503);
  } finally {
    console.error = original;
  }
});
