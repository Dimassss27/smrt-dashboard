const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const JSZip = require("jszip");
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
const emailSchedule = loadTypescript("src/lib/email-schedule.ts", {});

test("email schedule validates recipients and matches selected day and time", () => {
  const schedule = emailSchedule.parseEmailSchedule({
    enabled: true, time: "07:30", days: [5, 1], recipients: [" team@example.com "] ,
  });
  assert.deepEqual(schedule, { enabled: true, time: "07:30", days: [1, 5], recipients: ["team@example.com"] });
  assert.equal(emailSchedule.isEmailScheduleDue(schedule, "2026-12-11", "07:30"), true);
  assert.equal(emailSchedule.isEmailScheduleDue(schedule, "2026-12-10", "07:30"), false);
  assert.equal(emailSchedule.isEmailScheduleDue(schedule, "2026-12-11", "07:00"), false);
  assert.equal(emailSchedule.parseEmailSchedule({ ...schedule, recipients: ["invalid"] }), null);
  assert.equal(emailSchedule.parseEmailSchedule({ ...schedule, recipients: [] }), null);
  assert.equal(emailSchedule.parseEmailSchedule({ ...schedule, days: [] }), null);
});

test("email schedule API guards access and validates updates", async () => {
  const saved = [];
  let denied = true;
  const api = loadTypescript("src/app/api/daily-movement/email-schedule/route.ts", {
    "@/lib/auth": { guard: async () => denied ? Response.json({ error: "Belum login" }, { status: 401 }) : null },
    "@/lib/email-schedule": emailSchedule,
    "@/lib/email-schedule-store": {
      getEmailSchedule: async () => ({ enabled: false, time: "07:00", days: [], recipients: [] }),
      saveEmailSchedule: async schedule => saved.push(schedule),
    },
  });
  assert.equal((await api.GET()).status, 401);
  denied = false;
  assert.equal((await api.GET()).status, 200);
  const request = body => new Request("http://localhost/api/daily-movement/email-schedule", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  assert.equal((await api.PUT(request({ enabled: true, time: "07:00", days: [1], recipients: ["bad"] }))).status, 400);
  const valid = { enabled: true, time: "08:30", days: [1, 5], recipients: ["ops@example.com"] };
  assert.equal((await api.PUT(request(valid))).status, 200);
  assert.deepEqual(saved, [valid]);
});

test("email scheduler sends once for configured day with previous-day data", async () => {
  const previousDateClass = global.Date;
  const previousSetTimeout = global.setTimeout;
  const previousScheduler = global.htrScheduler;
  const previousTimeZone = process.env.HTR_TIMEZONE;
  const previousEnabled = process.env.HTR_SCHEDULER_ENABLED;
  let tick;
  let claimed = false;
  const sent = [];
  class FixedDate extends previousDateClass {
    constructor(...args) { super(...(args.length ? args : ["2026-12-11T00:30:00Z"])); }
  }
  global.Date = FixedDate;
  global.setTimeout = callback => { tick = callback; return 1; };
  delete global.htrScheduler;
  process.env.HTR_TIMEZONE = "Asia/Jakarta";
  delete process.env.HTR_SCHEDULER_ENABLED;
  try {
    const scheduler = loadTypescript("src/lib/htr-scheduler.ts", {
      "@/lib/daily-movement-email": { sendDailyMovementReport: async (date, recipients) => { sent.push({ date, recipients }); return { date, recipients: recipients.length }; } },
      "@/lib/htr-sync": { getPreviousDate: () => "2026-12-10", syncHtrDate: async () => ({}) },
      "@/lib/email-schedule": emailSchedule,
      "@/lib/email-schedule-store": {
        getEmailSchedule: async () => ({ enabled: true, time: "07:30", days: [5], recipients: ["ops@example.com"] }),
        claimEmailDate: async () => { if (claimed) return false; claimed = true; return true; },
        releaseEmailDate: async () => { claimed = false; },
      },
      "@/lib/prisma": { prisma: { dailyMovement: { count: async () => 1 } } },
    });
    scheduler.startHtrScheduler();
    await tick();
    await tick();
    assert.deepEqual(sent, [{ date: "2026-12-10", recipients: ["ops@example.com"] }]);
  } finally {
    global.Date = previousDateClass;
    global.setTimeout = previousSetTimeout;
    if (previousScheduler === undefined) delete global.htrScheduler;
    else global.htrScheduler = previousScheduler;
    if (previousTimeZone === undefined) delete process.env.HTR_TIMEZONE;
    else process.env.HTR_TIMEZONE = previousTimeZone;
    if (previousEnabled === undefined) delete process.env.HTR_SCHEDULER_ENABLED;
    else process.env.HTR_SCHEDULER_ENABLED = previousEnabled;
  }
});
const client = loadTypescript(
  "src/app/dashboard/equipment/daily-movement/_client.tsx",
  { "@/types": types },
  "\nexport { parseHTRFile, calculateStockRecords, buildTableRows, buildCalendarRecords, exportToExcel, buildSummaryMovementPreview, buildSummaryDetailsPreview };",
);
const movementExcel = loadTypescript("src/lib/build-movement-excel.ts", { "@/types": types });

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

test("Excel export includes month-to-date totals and REPO IN in monthly summary", async () => {
  const movement = (date, count) => {
    const record = {
      id: `SITC-${date}`,
      date,
      carrier: "SITC",
      ...counts(),
      stock: { ...zero },
      openingStock: { ...zero },
    };
    record.inImport["20"] = count;
    record.inOB["20"] = count === 3 ? 2 : 0;
    record.inOB["45"] = count === 3 ? 1 : 0;
    record.outExport["20"] = count === 3 ? 1 : 0;
    record.outRepo["20"] = count === 3 ? 4 : 0;
    record.stock["20"] = count;
    return record;
  };
  const november = movement("2026-11-17", 100);
  const december = movement("2026-12-09", 3);
  const decemberEmpty = movement("2026-12-31", 0);
  const OriginalDate = global.Date;
  const OriginalFetch = global.fetch;
  const OriginalDocument = global.document;
  const OriginalCreateObjectURL = URL.createObjectURL;
  const OriginalRevokeObjectURL = URL.revokeObjectURL;
  let downloadedBlob;
  class FixedDate extends OriginalDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-12-10T12:00:00Z"]));
    }
  }
  global.Date = FixedDate;
  global.fetch = async () => new Response(fs.readFileSync(path.join(root, "public/templates/smrt-daily-movement-template.xlsx")));
  global.document = { createElement: () => ({ click() {} }) };
  URL.createObjectURL = blob => { downloadedBlob = blob; return "blob:test"; };
  URL.revokeObjectURL = () => {};
  try {
    await client.exportToExcel([december], "ALL", [november, december, decemberEmpty]);
    const workbook = XLSX.read(await downloadedBlob.arrayBuffer(), { type: "array" });
    const outputZip = await JSZip.loadAsync(await downloadedBlob.arrayBuffer());
    const monthly = workbook.Sheets["Summary-movement"];
    const details = workbook.Sheets["SUMMARY-Details"];
    assert.equal(monthly.D33.v, 100);
    assert.equal(monthly.D34.v, 3);
    assert.equal(monthly.C34.v, Math.floor(Date.UTC(2026, 11, 9) / 86400000) + 25569);
    for (const row of [34, 50, 66, 81, 97]) assert.equal(monthly[`C${row}`].w, "9-Dec", `month cell C${row}`);
    assert.equal(monthly.D50.v, 2);
    assert.equal(monthly.F50.v, 1);
    assert.equal(monthly.D97.v, 5);
    assert.equal(monthly.G97.v, 5);
    assert.match(details.A3.v, /DECEMBER 2026/);
    assert.equal(details.B8.v, 3);
    assert.equal(details.G8.v, 2);
    const chart = await outputZip.file("xl/charts/chart1.xml").async("string");
    assert.ok(chart.includes("'Summary-movement'!$D$34:$D$34"));
    assert.ok(!chart.includes("'Summary-movement'!$D$33:$D$33"));
    assert.match(chart, /<c:pt[^>]*idx="0"><c:v>3<\/c:v><\/c:pt>/);
  } finally {
    global.Date = OriginalDate;
    global.fetch = OriginalFetch;
    global.document = OriginalDocument;
    URL.createObjectURL = OriginalCreateObjectURL;
    URL.revokeObjectURL = OriginalRevokeObjectURL;
  }
});

test("emailed Excel keeps blue December month cells and bottom borders", async () => {
  const template = fs.readFileSync(path.join(root, "public/templates/smrt-daily-movement-template.xlsx"));
  const output = await movementExcel.buildMovementExcel(template, [], [], "2026-12");
  const zip = await JSZip.loadAsync(output);
  const workbookXml = await zip.file("xl/workbook.xml").async("string");
  const relationshipsXml = await zip.file("xl/_rels/workbook.xml.rels").async("string");
  const sheetAttributes = [...workbookXml.matchAll(/<sheet\b([^>]*)\/?\s*>/g)]
    .map(match => match[1]).find(attributes => /\bname="Summary-movement"/.test(attributes));
  const relationshipId = sheetAttributes?.match(/\br:id="([^"]+)"/)?.[1];
  const relationshipAttributes = [...relationshipsXml.matchAll(/<Relationship\b([^>]*)\/?\s*>/g)]
    .map(match => match[1]).find(attributes => attributes.includes(`Id="${relationshipId}"`));
  const target = relationshipAttributes?.match(/\bTarget="([^"]+)"/)?.[1];
  const summaryPath = target?.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const summary = await zip.file(summaryPath).async("string");
  const styles = await zip.file("xl/styles.xml").async("string");
  const cellXfs = styles.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? "";
  const cellStyles = cellXfs.split("<xf ").slice(1).map(style => style.slice(0, style.indexOf(">")));
  const fillsXml = styles.match(/<fills\b[^>]*>([\s\S]*?)<\/fills>/)?.[1] ?? "";
  const fills = fillsXml.split("<fill>").slice(1).map(fill => fill.slice(0, fill.indexOf("</fill>") + 7));
  const bordersXml = styles.match(/<borders\b[^>]*>([\s\S]*?)<\/borders>/)?.[1] ?? "";
  const borders = [...bordersXml.matchAll(/<border\b[^>]*>[\s\S]*?<\/border>/g)].map(match => match[0]);
  const row34 = summary.match(/<row\b[^>]*\br="34"[^>]*>[\s\S]*?<\/row>/)?.[0];
  const cellC34 = row34?.match(/<c\b[^>]*\br="C34"[^>]*\/?\s*>/)?.[0];
  const styleIndex = Number(cellC34?.match(/\bs="(\d+)"/)?.[1]);

  assert.ok(cellC34, "December month cell exists");
  assert.match(cellStyles[styleIndex], /\bfillId="3"/, `C34 style ${styleIndex}: ${cellC34}`);
  const row97 = summary.match(/<row\b[^>]*\br="97"[^>]*>[\s\S]*?<\/row>/)?.[0];
  const cellD97 = row97?.match(/<c\b[^>]*\br="D97"[^>]*\/?\s*>/)?.[0];
  assert.ok(cellD97, `D97 exists in ${row97?.slice(0, 300)}`);
  const cellC97 = row97?.match(/<c\b[^>]*\br="C97"[^>]*\/?\s*>/)?.[0];
  const monthStyleIndex = Number(cellC97?.match(/\bs="(\d+)"/)?.[1]);
  assert.match(cellStyles[monthStyleIndex], /\bfillId="3"/, `C97 style ${monthStyleIndex}: ${cellC97}`);
  assert.match(fills[3], /rgb="FF00B0F0"/);
  const bottomStyleIndex = Number(cellD97?.match(/\bs="(\d+)"/)?.[1]);
  const borderIndex = Number(cellStyles[bottomStyleIndex]?.match(/\bborderId="(\d+)"/)?.[1]);
  assert.match(borders[borderIndex], /<bottom\b[^>]*\bstyle="[^\"]+"/, `D97 ${cellD97}, style ${bottomStyleIndex}: ${borders[borderIndex]}`);
  for (const rowNumber of [34, 50, 66, 81, 97]) {
    const rowTag = summary.match(new RegExp(`<row\\b[^>]*\\br="${rowNumber}"[^>]*>`))?.[0];
    assert.match(rowTag, /\bthickBot="1"/, `December row ${rowNumber} has a bottom border`);
  }
});

test("dashboard summary previews aggregate selected-month movement and details", () => {
  const record = {
    id: "SITC-2026-12-09",
    date: "2026-12-09",
    carrier: "SITC",
    ...counts(),
    stock: { ...zero, "20": 6 },
    openingStock: { ...zero },
  };
  record.inImport["20"] = 2;
  record.inOB["40HC"] = 1;
  record.inOnHire["45"] = 1;
  record.outExport["20"] = 1;
  record.outRepo["40GP"] = 1;
  record.outFreeUse["45"] = 1;
  record.outOffHire["40HC"] = 1;

  const movement = client.buildSummaryMovementPreview([record], "ALL");
  const sitcMovement = movement.find(row => row.carrier === "SITC");
  const movementTotal = movement.find(row => row.carrier === "TOTAL");
  assert.deepEqual(sitcMovement.groups[0], { incoming: [2, 0, 0], outgoing: [1, 0, 0] });
  assert.deepEqual(sitcMovement.groups[1], { incoming: [0, 1, 0], outgoing: [0, 1, 0] });
  assert.deepEqual(sitcMovement.groups[3].outgoing, [0, 0, 1]);
  assert.deepEqual(movementTotal.groups[4], { incoming: [2, 1, 1], outgoing: [1, 2, 1] });

  const details = client.buildSummaryDetailsPreview([record], "ALL");
  const sitcDetails = details.find(row => row.carrier === "SITC");
  const detailsTotal = details.find(row => row.carrier === "TOTAL MOVEMENT");
  assert.equal(sitcDetails.values[0], 2);
  assert.equal(sitcDetails.values[7], 1);
  assert.equal(sitcDetails.values[14], 1);
  assert.equal(sitcDetails.values[31], 1);
  assert.equal(sitcDetails.values[46], 6);
  assert.equal(detailsTotal.values[38], 4);
});

test("save, reload, repeat and opposite directions preserve data", async () => {
  const db = database();
  const api = loadTypescript("src/app/api/daily-movement/route.ts", {
    "@/types": types,
    "@/lib/prisma": db,
    "@/lib/auth": { guard: async () => null },
  });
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
  const api = loadTypescript("src/app/api/daily-movement/route.ts", {
    "@/types": types, "@/lib/prisma": db, "@/lib/auth": { guard: async () => null },
  });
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

test("database GET allows negative opening stock but rejects negative movement counts", async () => {
  const record = {
    id: 1,
    date: "2026-12-09",
    carrier: "CULINES",
    ...counts(),
    openingStock: { ...zero, "20": -4 },
  };
  const api = loadTypescript("src/app/api/daily-movement/route.ts", {
    "@/types": types,
    "@/lib/prisma": { prisma: { dailyMovement: { findMany: async () => [record] } } },
    "@/lib/auth": { guard: async () => null },
  });
  const response = await api.GET();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).movements[0].openingStock["20"], -4);

  record.inImport["20"] = -1;
  assert.equal((await api.GET()).status, 500);
});

test("HTR IN 20FR is counted in the 20-foot column", () => {
  const sync = loadTypescript("src/lib/htr-sync.ts", {
    "@prisma/client": { Prisma: {} },
    "@/lib/prisma": { prisma: {} },
    "@/types": types,
  }, "\nexport { mapRows };");
  const items = sync.mapRows([{
    CarrierCode: "SIT", CntrSize: "20", CntrType: "FR", GetInReason: "IM",
    GetInDate: "2026-12-15 10:29:45",
  }], "in", "2026-12-15");
  assert.equal(items[0].counts.inImport["20"], 1);

  const sheet = XLSX.utils.aoa_to_sheet([
    ["Customer Code", "Size & Type", "Dtm In", "Act In"],
    ["SIT", "20FR", "2026-12-15", "IM"],
  ]);
  assert.equal(client.parseHTRFile(sheet)[0].record.inImport["20"], 1);
});

test("HTR sync refreshes an expired API token through configured login", async () => {
  const operations = [];
  const prisma = {
    dailyMovement: {
      findMany: async () => [],
      upsert: args => args,
    },
    $transaction: async items => operations.push(...items),
  };
  const environmentNames = [
    "HTR_API_URL", "HTR_API_METHOD", "HTR_API_HEADERS", "HTR_API_TOKEN", "HTR_API_TOKEN_HEADER",
    "HTR_INBOUND_QUERY", "HTR_INBOUND_BODY", "HTR_OUTBOUND_QUERY", "HTR_OUTBOUND_BODY",
    "HTR_LOGIN_URL", "HTR_LOGIN_METHOD", "HTR_LOGIN_USERNAME_FIELD", "HTR_LOGIN_PASSWORD_FIELD",
    "HTR_USERNAME", "HTR_PASSWORD", "HTR_LOGIN_HEADERS", "HTR_LOGIN_BODY",
  ];
  const previousEnvironment = Object.fromEntries(environmentNames.map(name => [name, process.env[name]]));
  for (const name of environmentNames) delete process.env[name];
  process.env.HTR_API_METHOD = "POST";
  process.env.HTR_API_URL = "http://htr.test/api/query";
  process.env.HTR_LOGIN_URL = "http://htr.test/api/login";
  process.env.HTR_USERNAME = "211432284341130448";
  process.env.HTR_PASSWORD = "secret";
  process.env.HTR_API_TOKEN = "Bearer expired-token";
  let loginCalls = 0;
  let htrCalls = 0;
  const previousFetch = global.fetch;
  global.fetch = async url => {
    if (String(url).includes("/api/login")) {
      loginCalls++;
      return new Response(JSON.stringify({ Data: { token: "Bearer eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDM2ODUwODB9." } }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    htrCalls++;
    if (htrCalls === 1) {
      return new Response(JSON.stringify({ Success: false, ErrorCode: 401, Msg: "token expired" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ Data: { data: [] } }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const sync = loadTypescript("src/lib/htr-sync.ts", {
      "@prisma/client": { Prisma: {} },
      "@/lib/prisma": { prisma },
      "@/types": types,
    });
    const result = await sync.syncHtrDate("2026-12-12");
    assert.deepEqual(result, { date: "2026-12-12", rows: 0, carriers: 0 });
    assert.equal(loginCalls, 1);
    assert.equal(htrCalls, 3);
  } finally {
    global.fetch = previousFetch;
    for (const name of environmentNames) {
      if (previousEnvironment[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnvironment[name];
    }
  }
});

test("HTR sync preserves unknown carrier codes instead of stopping the batch", async () => {
  const operations = [];
  const prisma = {
    dailyMovement: {
      findMany: async () => [],
      upsert: args => args,
    },
    $transaction: async items => operations.push(...items),
  };
  const previousFetch = global.fetch;
  const environmentNames = ["HTR_API_URL", "HTR_API_METHOD", "HTR_API_HEADERS", "HTR_API_TOKEN", "HTR_API_TOKEN_HEADER", "HTR_INBOUND_QUERY", "HTR_INBOUND_BODY", "HTR_OUTBOUND_QUERY", "HTR_OUTBOUND_BODY"];
  const previousEnvironment = Object.fromEntries(environmentNames.map(name => [name, process.env[name]]));
  for (const name of environmentNames) delete process.env[name];
  process.env.HTR_API_METHOD = "POST";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (Object.hasOwn(body, "BeginGetInDate")) {
      return new Response(JSON.stringify({ Data: { data: [{ CarrierCode: "NEW1", CntrSize: "20", CntrType: "GP", GetInReason: "RPI", GetInReasonValue: "Repo In", GetInDate: "2026-12-12" }] } }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ Data: { data: [] } }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const originalWarn = console.warn;
    console.warn = () => {};
    const sync = loadTypescript("src/lib/htr-sync.ts", {
      "@prisma/client": { Prisma: {} },
      "@/lib/prisma": { prisma },
      "@/types": types,
    });
    const result = await sync.syncHtrDate("2026-12-12");
    assert.deepEqual(result, { date: "2026-12-12", rows: 1, carriers: 1 });
    assert.equal(operations.length, 1);
    assert.equal(operations[0].where.date_carrier.carrier, "NEW1");
    assert.equal(operations[0].create.inOB["20"], 1);
    console.warn = originalWarn;
  } finally {
    global.fetch = previousFetch;
    for (const name of environmentNames) {
      if (previousEnvironment[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnvironment[name];
    }
  }
});

test("HTR sync maps KCA-S and routes Sublease OUT to Free Use", async () => {
  const operations = [];
  const prisma = {
    dailyMovement: {
      findMany: async () => [],
      upsert: args => args,
    },
    $transaction: async items => operations.push(...items),
  };
  const environmentNames = [
    "HTR_API_URL", "HTR_API_METHOD", "HTR_API_HEADERS", "HTR_API_TOKEN", "HTR_API_TOKEN_HEADER",
    "HTR_OUTBOUND_QUERY", "HTR_OUTBOUND_BODY",
  ];
  const previousEnvironment = Object.fromEntries(environmentNames.map(name => [name, process.env[name]]));
  const originalFetch = global.fetch;
  for (const name of environmentNames) delete process.env[name];
  process.env.HTR_API_METHOD = "POST";
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const isInbound = Object.hasOwn(body, "BeginGetInDate");
    const rows = isInbound ? [
      {
        CarrierCode: "YSD", CntrSize: "40", CntrType: "GP",
        GetInReason: "RPI", GetInReasonValue: "Repo In", GetInDate: "2026-12-09",
      },
      {
        CarrierCode: "YSD", CntrSize: "40", CntrType: "GP",
        GetInReason: "RPI", GetInReasonValue: "Repo In", GetInDate: "2026-12-09",
      },
      {
        CarrierCode: "YSD", CntrSize: "40", CntrType: "GP",
        GetInReason: "RPI", GetInReasonValue: "Repo In", GetInDate: "2026-12-09",
      },
    ] : [
      {
        CarrierCode: "KCA-S", CntrSize: "20", CntrType: "GP",
        GetOutReason: "EX", GetOutDate: "2026-12-09",
      },
      {
        CarrierCode: "KCA-V", CntrSize: "20", CntrType: "GP",
        GetOutReason: "EX", GetOutDate: "2026-12-09",
      },
      {
        CarrierCode: "MTL", CntrSize: "20", CntrType: "GP",
        GetOutReason: "FRE", GetOutDate: "2026-12-09",
      },
      {
        CarrierCode: "MTL", CntrSize: "20", CntrType: "GP",
        GetOutReason: "FRE", GetOutDate: "2026-12-09",
      },
      {
        CarrierCode: "SIT", CntrSize: "45", CntrType: "HC",
        GetOutReason: "SL", GetOutReasonValue: "Sublease", GetOutDate: "2026-12-09",
      },
    ];
    return new Response(JSON.stringify({ Data: { data: rows } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const sync = loadTypescript("src/lib/htr-sync.ts", {
      "@prisma/client": { Prisma: {} },
      "@/lib/prisma": { prisma },
      "@/types": types,
    });
    const result = await sync.syncHtrDate("2026-12-09");
    assert.deepEqual(result, { date: "2026-12-09", rows: 4, carriers: 4 });
    assert.equal(operations.length, 4);
    const kca = operations.find(operation => operation.where.date_carrier.carrier === "KCA");
    const sitc = operations.find(operation => operation.where.date_carrier.carrier === "SITC");
    const yasuda = operations.find(operation => operation.where.date_carrier.carrier === "YASUDA");
    const map = operations.find(operation => operation.where.date_carrier.carrier === "MAP");
    assert.equal(kca.create.outExport["20"], 2);
    assert.equal(map.create.outFreeUse["20"], 2);
    assert.equal(sitc.create.outFreeUse["45"], 1);
    assert.equal(sitc.create.inOnHire["45"], 0);
    assert.equal(yasuda.create.inOB["40GP"], 3);
  } finally {
    global.fetch = originalFetch;
    for (const name of environmentNames) {
      if (previousEnvironment[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnvironment[name];
    }
  }
});
