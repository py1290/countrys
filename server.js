const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(path.join(__dirname, 'public')));

let ADMIN_PASSWORD = "adminmkoskesh26";
const ADMIN_FILE = path.join(__dirname, 'admin.json');
try {
  if (fs.existsSync(ADMIN_FILE)) {
    const ad = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8'));
    if (ad && ad.password) ADMIN_PASSWORD = String(ad.password);
  }
} catch (e) {}
function saveAdminPassword(pw) {
  ADMIN_PASSWORD = String(pw);
  try { fs.writeFileSync(ADMIN_FILE, JSON.stringify({ password: ADMIN_PASSWORD })); } catch (e) {}
}

// ===== Security & Logging =====
const LOG_FILE = path.join(__dirname, 'game_logs.json');
const MAX_AUDIT = 500;
let auditLogs = [];
try {
  if (fs.existsSync(LOG_FILE)) {
    auditLogs = JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
    if (!Array.isArray(auditLogs)) auditLogs = [];
  }
} catch (e) { auditLogs = []; }

function saveAudit() {
  try {
    if (auditLogs.length > MAX_AUDIT) auditLogs = auditLogs.slice(-MAX_AUDIT);
    fs.writeFileSync(LOG_FILE, JSON.stringify(auditLogs));
  } catch (e) {}
}

function audit(kind, message, meta = {}) {
  const entry = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    time: Date.now(),
    kind, // admin | security | game | system
    message: String(message).slice(0, 300),
    meta
  };
  auditLogs.push(entry);
  if (auditLogs.length > MAX_AUDIT) auditLogs = auditLogs.slice(-MAX_AUDIT);
  if (auditLogs.length % 5 === 0) saveAudit();
  return entry;
}

// Admin login rate limit: ip/ws -> { fails, lockedUntil }
const adminAttempts = new Map();
const ADMIN_MAX_FAILS = 5;
const ADMIN_LOCK_MS = 10 * 60 * 1000;
const ADMIN_SESSION_MS = 6 * 60 * 60 * 1000; // 6 hours
const adminSessions = new Map(); // token -> { exp }

function getClientIp(ws) {
  try {
    const req = ws._socket;
    return (req && req.remoteAddress) || 'unknown';
  } catch (e) {
    return 'unknown';
  }
}

function checkAdminLock(key) {
  const a = adminAttempts.get(key);
  if (!a) return null;
  if (a.lockedUntil && Date.now() < a.lockedUntil) {
    return Math.ceil((a.lockedUntil - Date.now()) / 1000);
  }
  if (a.lockedUntil && Date.now() >= a.lockedUntil) {
    adminAttempts.delete(key);
  }
  return null;
}

function recordAdminFail(key) {
  const a = adminAttempts.get(key) || { fails: 0, lockedUntil: 0 };
  a.fails += 1;
  if (a.fails >= ADMIN_MAX_FAILS) {
    a.lockedUntil = Date.now() + ADMIN_LOCK_MS;
    a.fails = 0;
    audit('security', 'قفل موقت ورود ادمین', { key });
  }
  adminAttempts.set(key, a);
}

function recordAdminSuccess(key) {
  adminAttempts.delete(key);
}

function issueAdminSession(ws) {
  const token = makeToken();
  adminSessions.set(token, { exp: Date.now() + ADMIN_SESSION_MS });
  ws.isAdmin = true;
  ws.adminToken = token;
  return token;
}

function validateAdmin(ws) {
  if (!ws.isAdmin || !ws.adminToken) return false;
  const s = adminSessions.get(ws.adminToken);
  if (!s || Date.now() > s.exp) {
    const tok = ws.adminToken;
    ws.isAdmin = false;
    ws.adminToken = null;
    if (tok) adminSessions.delete(tok);
    return false;
  }
  // slide expiration lightly
  s.exp = Date.now() + ADMIN_SESSION_MS;
  return true;
}



// ===== System Error Management =====
const ERROR_FILE = path.join(__dirname, 'system_errors.json');
const MAX_ERRORS = 200;
let systemErrors = [];
try {
  if (fs.existsSync(ERROR_FILE)) {
    systemErrors = JSON.parse(fs.readFileSync(ERROR_FILE, 'utf8'));
    if (!Array.isArray(systemErrors)) systemErrors = [];
  }
} catch (e) { systemErrors = []; }

function saveSystemErrors() {
  try {
    if (systemErrors.length > MAX_ERRORS) systemErrors = systemErrors.slice(-MAX_ERRORS);
    fs.writeFileSync(ERROR_FILE, JSON.stringify(systemErrors));
  } catch (e) {}
}

function logSystemError(where, err, meta = {}) {
  const message = err && err.message ? err.message : String(err);
  const stack = err && err.stack ? String(err.stack).slice(0, 800) : '';
  const entry = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    time: Date.now(),
    where: String(where).slice(0, 80),
    message: message.slice(0, 300),
    stack,
    meta
  };
  systemErrors.push(entry);
  if (systemErrors.length > MAX_ERRORS) systemErrors = systemErrors.slice(-MAX_ERRORS);
  saveSystemErrors();
  try { audit('system', `[${where}] ${message}`, meta); } catch (e) {}
  console.error('[SYSTEM]', where, message);
  return entry;
}

function safeHandler(where, fn) {
  return (...args) => {
    try {
      return fn(...args);
    } catch (err) {
      logSystemError(where, err);
    }
  };
}


const MAX_PLAYERS = 50;
const SAVE_FILE = path.join(__dirname, 'world.json');
const SAVE_TEMP = path.join(__dirname, 'world.tmp.json');
const MAX_LOG = 200;
const DEFAULT_DAILY_STATEMENTS = 8;
const INCOME_INTERVAL_MS = 24 * 60 * 60 * 1000;
const START_MONEY = 10000;

const COUNTRY_NAMES = [
  "آلتاریا", "برونیا", "کالِرا", "دراکوسا", "الِویا",
  "فورنِس", "گالِند", "هلیوس", "ایزورا", "جاوِرا",
  "کایروس", "لومینار", "مِریدیا", "نِروسا", "اُریون",
  "پِلاریس", "کوِنترا", "رِیوا", "سولاریس", "وِسپرا"
];

const NEIGHBORS = {
  0:[1,2,5],1:[0,2,3,6],2:[0,1,3,4,7],3:[1,2,4,8],4:[2,3,9],
  5:[0,6,10],6:[1,5,7,11],7:[2,6,8,12],8:[3,7,9,13],9:[4,8,14],
  10:[5,11,15],11:[6,10,12,16],12:[7,11,13,17],13:[8,12,14,18],14:[9,13,19],
  15:[10,16],16:[11,15,17],17:[12,16,18],18:[13,17,19],19:[14,18]
};

const BUILDINGS = {
  mine:       { name: "معدن",          cost: { money: 800, metal: 0, oil: 0, food: 0 },      produce: { metal: 400, money: 400 }, defense: 0 },
  deep_mine:  { name: "معدن عمیق",     cost: { money: 2200, metal: 30, oil: 10, food: 0 },   produce: { metal: 1100, money: 1100 }, defense: 0 },
  refinery:   { name: "پالایشگاه",     cost: { money: 1500, metal: 20, oil: 0, food: 0 },     produce: { oil: 750, money: 750 }, defense: 0 },
  oilrig:     { name: "دکل نفتی",      cost: { money: 3500, metal: 50, oil: 0, food: 10 },   produce: { oil: 1750, money: 1750 }, defense: 0 },
  factory:    { name: "کارخانه",       cost: { money: 2200, metal: 40, oil: 10, food: 0 },   produce: { money: 1100, metal: 1100 }, defense: 0 },
  heavy_ind:  { name: "صنایع سنگین",   cost: { money: 4500, metal: 80, oil: 30, food: 10 },  produce: { money: 2250, metal: 2250 }, defense: 0 },
  farm:       { name: "مزرعه",         cost: { money: 900, metal: 0, oil: 0, food: 0 },       produce: { food: 450, money: 450 }, defense: 0 },
  agrihub:    { name: "قطب کشاورزی",   cost: { money: 2800, metal: 20, oil: 10, food: 0 },   produce: { food: 1400, money: 1400 }, defense: 0 },
  power:      { name: "نیروگاه",       cost: { money: 1100, metal: 15, oil: 0, food: 0 },     produce: { oil: 550, money: 550 }, defense: 0 },
  solar:      { name: "نیروگاه خورشیدی", cost: { money: 2000, metal: 40, oil: 0, food: 0 },   produce: { money: 1000, oil: 1000 }, defense: 0 },
  bank:       { name: "بانک",          cost: { money: 3000, metal: 0, oil: 0, food: 0 },      produce: { money: 1500 }, defense: 0 },
  stock:      { name: "بورس",          cost: { money: 5000, metal: 10, oil: 10, food: 10 },  produce: { money: 2500 }, defense: 0 },
  trade:      { name: "مرکز تجارت",    cost: { money: 2800, metal: 10, oil: 10, food: 10 },  produce: { money: 1400, food: 1400 }, defense: 0 },
  port:       { name: "بندر تجاری",    cost: { money: 4000, metal: 40, oil: 20, food: 20 },  produce: { money: 2000, oil: 2000, food: 2000 }, defense: 0 },
  tech:       { name: "مرکز فناوری",   cost: { money: 3800, metal: 30, oil: 20, food: 10 },  produce: { money: 1900, metal: 1900 }, defense: 0 },
  defense:    { name: "پدافند سبک",    cost: { money: 1800, metal: 30, oil: 0, food: 0 },    produce: {}, defense: 60 },
  bunker:     { name: "پناهگاه",       cost: { money: 3200, metal: 50, oil: 0, food: 10 },   produce: {}, defense: 120 },
  aa:         { name: "پدافند هوایی",  cost: { money: 2500, metal: 40, oil: 15, food: 0 },   produce: {}, defense: 90 },
  wall:       { name: "دیوار دفاعی",   cost: { money: 1500, metal: 25, oil: 0, food: 0 },    produce: {}, defense: 45 },
  fortress:   { name: "دژ نظامی",      cost: { money: 5000, metal: 100, oil: 20, food: 20 }, produce: {}, defense: 200 },
  radar:      { name: "رادار",         cost: { money: 2700, metal: 35, oil: 25, food: 0 },   produce: {}, defense: 70 }
};

const UNITS = {
  soldier:    { name: "سرباز",       cost: { money: 200, metal: 5, oil: 0, food: 10 },    attack: 15, defense: 20 },
  special:    { name: "نیروی ویژه",  cost: { money: 450, metal: 15, oil: 5, food: 15 },   attack: 35, defense: 30 },
  tank:       { name: "تانک",        cost: { money: 600, metal: 40, oil: 15, food: 5 },   attack: 40, defense: 50 },
  heavy_tank: { name: "تانک سنگین",  cost: { money: 1200, metal: 80, oil: 30, food: 10 }, attack: 75, defense: 90 },
  fighter:    { name: "جنگنده",      cost: { money: 900, metal: 30, oil: 40, food: 5 },   attack: 55, defense: 30 },
  bomber:     { name: "بمب‌افکن",    cost: { money: 1600, metal: 40, oil: 70, food: 10 }, attack: 100, defense: 20 },
  helicopter: { name: "هلیکوپتر",    cost: { money: 1100, metal: 35, oil: 45, food: 8 },  attack: 60, defense: 35 },
  missile:    { name: "موشک",        cost: { money: 1400, metal: 25, oil: 50, food: 0 },  attack: 90, defense: 10 },
  cruise:     { name: "موشک کروز",   cost: { money: 2200, metal: 30, oil: 80, food: 0 },  attack: 140, defense: 5 },
  artillery:  { name: "توپخانه",     cost: { money: 1100, metal: 45, oil: 20, food: 5 },  attack: 70, defense: 25 },
  rocket_art: { name: "راکت‌انداز",  cost: { money: 1800, metal: 55, oil: 40, food: 5 },  attack: 110, defense: 15 },
  navy:       { name: "ناو",         cost: { money: 2500, metal: 90, oil: 60, food: 20 }, attack: 85, defense: 70 },
  drone:      { name: "پهپاد",       cost: { money: 800, metal: 20, oil: 25, food: 0 },   attack: 45, defense: 15 },
  nuke:       { name: "بمب اتم",     cost: { money: 0, metal: 0, oil: 0, food: 0 },      attack: 500, defense: 0 }
};

const sessions = new Map(); // token -> { countryId, playerName }

let world = null;
let dirty = false;
let globalPhase = "peace";
let warEndTime = null;
let globalMessage = "";
let dailyStatementLimit = DEFAULT_DAILY_STATEMENTS;

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
}
function hashPass(pass) {
  return crypto.createHash('sha256').update(String(pass) + 'cw_salt_26').digest('hex');
}
function makeToken() {
  return crypto.randomBytes(24).toString('hex');
}

function createEmptyWorld() {
  const stateNames = ["شمال", "جنوب", "شرق", "غرب", "مرکزی"];
  const countries = [];
  for (let i = 0; i < 20; i++) {
    countries.push({
      id: i,
      originalName: COUNTRY_NAMES[i],
      name: COUNTRY_NAMES[i],
      ownerName: null,
      passwordHash: null,
      money: START_MONEY,
      resources: { money: START_MONEY, oil: 80, metal: 80, food: 80 },
      states: stateNames.map(n => ({ name: n, buildings: {}, troops: {} })),
      hasNuke: false,
      statementsToday: 0,
      lastStatementDay: "",
      lastIncomeAt: Date.now(),
      conquered: false,
      conqueredBy: null
    });
  }
  return { countries, log: ["🌍 جهان از نو ساخته شد"], statements: [], alliances: [], allianceRequests: [], tradeOffers: [], lastGlobalIncome: Date.now() };
}

function loadWorld() {
  try {
    if (fs.existsSync(SAVE_FILE)) {
      const data = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
      if (!data.statements) data.statements = [];
      if (!data.alliances) data.alliances = [];
      if (!data.allianceRequests) data.allianceRequests = [];
      if (!data.tradeOffers) data.tradeOffers = [];
      if (data.dailyStatementLimit) dailyStatementLimit = data.dailyStatementLimit;
      for (const c of data.countries) {
        if (c.statementsToday === undefined) c.statementsToday = 0;
        if (!c.lastStatementDay) c.lastStatementDay = "";
        if (!c.lastIncomeAt) c.lastIncomeAt = Date.now();
        if (c.passwordHash === undefined) c.passwordHash = null;
        if (c.conquered === undefined) c.conquered = false;
        if (c.conqueredBy === undefined) c.conqueredBy = null;
        if (!c.resources) c.resources = { money: c.money || START_MONEY, oil: 50, metal: 50, food: 50 };
        else { c.money = c.resources.money; }
        if (!Array.isArray(c.states)) c.states = [];
        if (c.banned === undefined) c.banned = false;
        if (c.frozen === undefined) c.frozen = false;
        if (c.ownerName && c.states.length === 0 && !c.conquered) {
          c.states = ["شمال", "جنوب", "شرق", "غرب", "مرکزی"].map(n => ({ name: n, buildings: {}, troops: {} }));
        }
      }
      console.log('✅ World loaded');
      return data;
    }
  } catch (e) { console.log('Load failed:', e.message); }
  return createEmptyWorld();
}

function saveWorld() {
  if (!dirty) return;
  try {
    world.dailyStatementLimit = dailyStatementLimit;
    if (world.log.length > MAX_LOG) world.log = world.log.slice(-MAX_LOG);
    if (world.statements.length > 100) world.statements = world.statements.slice(-100);
    fs.writeFileSync(SAVE_TEMP, JSON.stringify(world));
    fs.renameSync(SAVE_TEMP, SAVE_FILE);
    dirty = false;
  } catch (e) {
    logSystemError('saveWorld', e);
  }
}
function markDirty() { dirty = true; }

world = loadWorld();
setInterval(saveWorld, 20000);


function areAllies(a, b) {
  if (a == null || b == null || a === b) return false;
  return (world.alliances || []).some(al => al.members.includes(a) && al.members.includes(b));
}
function getAllyIds(countryId) {
  const ids = new Set();
  for (const al of (world.alliances || [])) {
    if (al.members.includes(countryId)) {
      for (const m of al.members) if (m !== countryId) ids.add(m);
    }
  }
  return [...ids];
}
function removeAlliancesOf(countryId) {
  world.alliances = (world.alliances || []).filter(al => !al.members.includes(countryId));
  world.allianceRequests = (world.allianceRequests || []).filter(r => r.fromId !== countryId && r.toId !== countryId);
  world.tradeOffers = (world.tradeOffers || []).filter(t => t.fromId !== countryId && t.toId !== countryId);
}


function emptyRes() { return { money: 0, oil: 0, metal: 0, food: 0 }; }
function ensureRes(c) {
  if (!c.resources) c.resources = { money: c.money || 0, oil: 50, metal: 50, food: 50 };
  if (typeof c.money === 'number' && c.resources.money == null) c.resources.money = c.money;
  c.money = c.resources.money; // keep legacy field in sync
  return c.resources;
}
function canAfford(c, cost) {
  const r = ensureRes(c);
  if (!cost || typeof cost === 'number') return r.money >= (cost || 0);
  return r.money >= (cost.money || 0) && r.oil >= (cost.oil || 0) && r.metal >= (cost.metal || 0) && r.food >= (cost.food || 0);
}
function payCost(c, cost) {
  const r = ensureRes(c);
  if (!cost) return;
  if (typeof cost === 'number') { r.money -= cost; c.money = r.money; return; }
  r.money -= (cost.money || 0);
  r.oil -= (cost.oil || 0);
  r.metal -= (cost.metal || 0);
  r.food -= (cost.food || 0);
  c.money = r.money;
}
function addRes(c, prod, mult = 1) {
  const r = ensureRes(c);
  if (!prod) return;
  for (const k of ['money', 'oil', 'metal', 'food']) {
    r[k] = (r[k] || 0) + ((prod[k] || 0) * mult);
  }
  c.money = r.money;
}
function getIncomeBreakdown(c) {
  const total = emptyRes();
  total.money += 120; // base
  for (const s of c.states) {
    for (const [t, n] of Object.entries(s.buildings || {})) {
      const b = BUILDINGS[t];
      if (!b || !b.produce) continue;
      for (const k of ['money', 'oil', 'metal', 'food']) {
        total[k] += (b.produce[k] || 0) * n;
      }
    }
  }
  return total;
}


function defaultStates() {
  return ["شمال", "جنوب", "شرق", "غرب", "مرکزی"].map(n => ({ name: n, buildings: {}, troops: {} }));
}
function healCountry(c) {
  if (!c) return;
  if (!Array.isArray(c.states)) c.states = [];
        if (c.banned === undefined) c.banned = false;
        if (c.frozen === undefined) c.frozen = false;
  // owned country must have states
  if (c.ownerName && c.states.length === 0 && !c.conquered) {
    c.states = defaultStates();
    c.conquered = false;
    c.conqueredBy = null;
    if (!c.resources) c.resources = { money: START_MONEY, oil: 80, metal: 80, food: 80 };
    c.money = (c.resources && c.resources.money) || c.money || START_MONEY;
    markDirty();
  }
  ensureRes(c);
}

function getCountryIncome(c) {
  return getIncomeBreakdown(c).money;
}

function processIncomes() {
  const now = Date.now();
  let any = false;
  for (const c of world.countries) {
    if (!c.ownerName || c.states.length === 0) continue;
    if (now - (c.lastIncomeAt || 0) >= INCOME_INTERVAL_MS) {
      const inc = getIncomeBreakdown(c);
      addRes(c, inc, 1);
      c.lastIncomeAt = now;
      addLog(`💰 درآمد روزانه ${c.name}: پول+${inc.money} نفت+${inc.oil} فلز+${inc.metal} غذا+${inc.food}`);
      any = true;
    }
  }
  if (any) { markDirty(); broadcastState(); saveWorld(); }
}
setInterval(processIncomes, 5 * 60 * 1000);

function isWarAllowed() {
  if (globalPhase === "war") return true;
  if (globalPhase === "timed_war" && warEndTime && Date.now() < warEndTime) return true;
  if (globalPhase === "timed_war" && warEndTime && Date.now() >= warEndTime) {
    globalPhase = "peace";
    warEndTime = null;
    globalMessage = "🕊️ زمان جنگ تمام شد.";
    broadcastAll({ type: "global_update", payload: getGlobalState() });
    return false;
  }
  return false;
}

function getGlobalState() {
  return {
    phase: globalPhase, warEndTime, warAllowed: isWarAllowed(),
    message: globalMessage, dailyLimit: dailyStatementLimit, serverTime: Date.now()
  };
}

function getMilitaryPower(c) {
  let power = 0;
  for (const s of c.states) {
    for (const [t, n] of Object.entries(s.troops || {})) {
      if (UNITS[t]) power += Math.floor((UNITS[t].attack + UNITS[t].defense) / 2) * n;
    }
    for (const [t, n] of Object.entries(s.buildings || {})) {
      if (BUILDINGS[t] && BUILDINGS[t].defense) power += BUILDINGS[t].defense * n;
    }
  }
  if (c.hasNuke) power += 200;
  return power;
}

function getDefensePower(c) {
  let def = 40;
  for (const s of c.states) {
    for (const [t, n] of Object.entries(s.troops || {})) {
      if (UNITS[t]) def += UNITS[t].defense * n;
    }
    for (const [t, n] of Object.entries(s.buildings || {})) {
      if (BUILDINGS[t] && BUILDINGS[t].defense) def += BUILDINGS[t].defense * n;
    }
  }
  return def;
}

function getTotalTroops(c, type) {
  let total = 0;
  for (const s of c.states) total += (s.troops && s.troops[type]) || 0;
  return total;
}

function removeTroops(c, type, amount) {
  let left = amount;
  for (const s of c.states) {
    if (left <= 0) break;
    const have = (s.troops && s.troops[type]) || 0;
    const take = Math.min(have, left);
    if (!s.troops) s.troops = {};
    s.troops[type] = have - take;
    if (s.troops[type] <= 0) delete s.troops[type];
    left -= take;
  }
  return amount - left;
}

function destroyBuildings(c, count) {
  let left = count;
  for (const s of c.states) {
    if (left <= 0) break;
    if (!s.buildings) continue;
    for (const key of Object.keys(s.buildings)) {
      if (left <= 0) break;
      if (BUILDINGS[key] && BUILDINGS[key].defense > 0) continue;
      const have = s.buildings[key] || 0;
      const take = Math.min(have, left);
      s.buildings[key] = have - take;
      if (s.buildings[key] <= 0) delete s.buildings[key];
      left -= take;
    }
  }
}

function destroyTroops(c, percent) {
  for (const s of c.states) {
    if (!s.troops) continue;
    for (const key of Object.keys(s.troops)) {
      const have = s.troops[key] || 0;
      const loss = Math.floor(have * percent);
      s.troops[key] = Math.max(0, have - loss);
      if (s.troops[key] <= 0) delete s.troops[key];
    }
  }
}

function addTroopsToFirst(c, type, count) {
  if (count <= 0 || !c.states.length) return;
  const st = c.states[0];
  if (!st.troops) st.troops = {};
  st.troops[type] = (st.troops[type] || 0) + count;
}

function resetDailyIfNeeded(c) {
  const today = todayKey();
  if (c.lastStatementDay !== today) {
    c.statementsToday = 0;
    c.lastStatementDay = today;
  }
}

function getPublicState(isAdmin = false) {
  return {
    countries: (() => {
      const onlineIds = new Set([...wss.clients].filter(cl => cl.countryId != null).map(cl => cl.countryId));
      return world.countries.map(c => {
      const base = {
        id: c.id,
        originalName: c.originalName,
        name: c.name,
        ownerName: c.ownerName,
        numStates: c.states.length,
        taken: !!c.ownerName,
        conquered: !!c.conquered || (c.states.length === 0),
        conqueredBy: c.conqueredBy || null,
        allyIds: getAllyIds(c.id),
        online: onlineIds.has(c.id),
        banned: !!c.banned,
        frozen: !!c.frozen
      };
      if (isAdmin) {
        const r = ensureRes(c);
        base.money = r.money;
        base.resources = { ...r };
        base.military = getMilitaryPower(c);
        base.income = getCountryIncome(c);
        base.states = c.states;
        base.hasNuke = !!c.hasNuke;
      }
      return base;
    });
    })(),
    log: world.log.slice(-30),
    statements: world.statements.slice(-50),
    alliances: world.alliances || [],
    allianceRequests: world.allianceRequests || [],
    tradeOffers: world.tradeOffers || [],
    playerCount: [...wss.clients].filter(c => c.countryId != null).length,
    global: getGlobalState()
  };
}

function getPrivateState(countryId) {
  if (countryId == null) return null;
  const c = world.countries[countryId];
  if (!c) return null;
  healCountry(c);
  resetDailyIfNeeded(c);
  const res = ensureRes(c);
  const inc = getIncomeBreakdown(c);
  return {
    money: res.money,
    resources: { ...res },
    income: inc.money,
    incomeBreakdown: inc,
    states: c.states || [],
    military: getMilitaryPower(c),
    defense: getDefensePower(c),
    neighbors: NEIGHBORS[countryId] || [],
    allyIds: getAllyIds(countryId),
    hasNuke: !!c.hasNuke,
    statementsToday: c.statementsToday,
    statementsLeft: Math.max(0, dailyStatementLimit - c.statementsToday),
    nextIncomeIn: Math.max(0, INCOME_INTERVAL_MS - (Date.now() - (c.lastIncomeAt || 0)))
  };
}

function broadcastAll(data) {
  const msg = JSON.stringify(data);
  for (const client of wss.clients) if (client.readyState === 1) client.send(msg);
}
function sendTo(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}
function broadcastState() {
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      sendTo(client, {
        type: 'state_update',
        payload: { public: getPublicState(!!client.isAdmin), private: getPrivateState(client.countryId) }
      });
    }
  }
}
function addLog(text) {
  world.log.push(text);
  markDirty();
  // mirror important events into audit
  if (/بن|ریست|فتح|بمب|ادمین|اتحاد|معامله/.test(text)) {
    audit('game', text);
  }
}

function issueSession(ws, countryId, playerName) {
  const token = makeToken();
  sessions.set(token, { countryId, playerName });
  ws.countryId = countryId;
  ws.playerName = playerName;
  ws.sessionToken = token;
  return token;
}

wss.on('connection', (ws) => {
  ws.id = Math.random().toString(36).slice(2);
  ws.countryId = null;
  ws.playerName = null;
  ws.isAdmin = false;
  ws.sessionToken = null;

  sendTo(ws, { type: 'global_update', payload: getGlobalState() });
  sendTo(ws, { type: 'state_update', payload: { public: getPublicState(false), private: null } });

  ws.on('message', (raw) => {
    let msg;
    try {
      try { msg = JSON.parse(raw); } catch { return; }
    } catch (err) {
      logSystemError('ws.parse', err);
      return;
    }
    try {
    const { type, payload } = msg;
    if (!type) return;

    // Auto session restore
    if (type === 'restore_session') {
      const token = payload.token;
      const sess = sessions.get(token);
      if (sess) {
        const c = world.countries[sess.countryId];
        if (c && c.ownerName === sess.playerName) {
          healCountry(c);
          if (c.states.length === 0) {
            sendTo(ws, { type: 'session_invalid' });
            return;
          }
          ws.countryId = sess.countryId;
          ws.playerName = sess.playerName;
          ws.sessionToken = token;
          processIncomes();
          sendTo(ws, {
            type: 'joined',
            payload: {
              countryId: sess.countryId,
              token,
              public: getPublicState(!!ws.isAdmin),
              private: getPrivateState(sess.countryId)
            }
          });
          return;
        }
      }
      sendTo(ws, { type: 'session_invalid' });
      return;
    }

    if (type === 'admin_login') {
      const ip = getClientIp(ws);
      const lockKey = ip + ':' + (ws.id || '');
      const wait = checkAdminLock(lockKey);
      if (wait) {
        audit('security', 'تلاش ورود ادمین در زمان قفل', { ip });
        sendTo(ws, { type: 'error', payload: { message: `ورود ادمین موقتاً قفل است (${wait} ثانیه)` } });
        return;
      }
      const pw = String(payload.password || '');
      if (pw && pw === ADMIN_PASSWORD) {
        recordAdminSuccess(lockKey);
        const adminToken = issueAdminSession(ws);
        audit('admin', 'ورود موفق ادمین', { ip });
        sendTo(ws, { type: 'admin_ok', payload: { global: getGlobalState(), adminToken } });
        sendTo(ws, { type: 'state_update', payload: { public: getPublicState(true), private: getPrivateState(ws.countryId) } });
      } else {
        recordAdminFail(lockKey);
        audit('security', 'ورود ناموفق ادمین', { ip });
        sendTo(ws, { type: 'error', payload: { message: 'رمز ادمین اشتباه است' } });
      }
      return;
    }

    if (type === 'admin_action') {
      if (!validateAdmin(ws)) {
        sendTo(ws, { type: 'error', payload: { message: 'نشست ادمین معتبر نیست؛ دوباره وارد شو' } });
        return;
      }
      const action = payload.action;

      
      if (action === 'kick_player') {
        const cid = payload.countryId;
        for (const client of wss.clients) {
          if (client.countryId === cid) {
            client.countryId = null;
            client.playerName = null;
            client.sessionToken = null;
            sendTo(client, { type: 'kicked', payload: { message: 'توسط ادمین اخراج شدی' } });
            sendTo(client, { type: 'state_update', payload: { public: getPublicState(false), private: null } });
          }
        }
        const c = world.countries[cid];
        if (c) addLog(`ادمین بازیکن ${c.ownerName || c.name} را اخراج کرد`);
      }
      if (action === 'ban_player') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          world.countries[cid].banned = true;
          for (const client of wss.clients) {
            if (client.countryId === cid) {
              client.countryId = null;
              client.playerName = null;
              client.sessionToken = null;
              sendTo(client, { type: 'kicked', payload: { message: 'حساب شما بن شد' } });
              sendTo(client, { type: 'state_update', payload: { public: getPublicState(false), private: null } });
            }
          }
          addLog(`🚫 ادمین ${world.countries[cid].name} را بن کرد`);
          audit('admin', 'بن بازیکن', { countryId: cid });
        }
      }
      if (action === 'unban_player') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          world.countries[cid].banned = false;
          addLog(`ادمین بن ${world.countries[cid].name} را برداشت`);
        }
      }
      if (action === 'freeze_player') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          world.countries[cid].frozen = true;
          addLog(`🔒 ادمین ${world.countries[cid].name} را قفل کرد`);
        }
      }
      if (action === 'unfreeze_player') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          world.countries[cid].frozen = false;
          addLog(`ادمین قفل ${world.countries[cid].name} را باز کرد`);
        }
      }
      if (action === 'reset_player_password') {
        const cid = payload.countryId;
        const np = (payload.password || '1234').trim();
        if (cid >= 0 && cid < 20 && world.countries[cid].ownerName) {
          world.countries[cid].passwordHash = hashPass(np);
          addLog(`ادمین رمز ${world.countries[cid].name} را ریست کرد`);
          sendTo(ws, { type: 'info', payload: { message: 'رمز جدید: ' + np } });
        }
      }
      if (action === 'release_country') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          const c = world.countries[cid];
          for (const client of wss.clients) {
            if (client.countryId === cid) {
              client.countryId = null;
              client.playerName = null;
              client.sessionToken = null;
              sendTo(client, { type: 'kicked', payload: { message: 'کشور آزاد شد' } });
            }
          }
          removeAlliancesOf(cid);
          c.ownerName = null;
          c.passwordHash = null;
          c.banned = false;
          c.frozen = false;
          c.conquered = false;
          c.conqueredBy = null;
          c.hasNuke = false;
          c.money = START_MONEY;
          c.resources = { money: START_MONEY, oil: 80, metal: 80, food: 80 };
          c.states = defaultStates();
          c.statementsToday = 0;
          addLog(`ادمین کشور ${c.name} را آزاد کرد`);
        }
      }


      if (action === 'get_system_errors') {
        sendTo(ws, { type: 'admin_system_errors', payload: { errors: systemErrors.slice(-100).reverse() } });
        return;
      }
      if (action === 'clear_system_errors') {
        systemErrors = [];
        saveSystemErrors();
        audit('admin', 'پاک کردن خطاهای سیستمی');
        sendTo(ws, { type: 'admin_system_errors', payload: { errors: [] } });
        sendTo(ws, { type: 'info', payload: { message: 'خطاهای سیستمی پاک شد' } });
        return;
      }
      if (action === 'get_logs') {
        const kind = payload.kind || 'all';
        let list = auditLogs.slice(-200);
        if (kind !== 'all') list = list.filter(l => l.kind === kind);
        sendTo(ws, { type: 'admin_logs', payload: { logs: list.reverse() } });
        return;
      }
      if (action === 'clear_logs') {
        auditLogs = [];
        saveAudit();
        audit('admin', 'پاک کردن لاگ‌ها');
        sendTo(ws, { type: 'admin_logs', payload: { logs: [] } });
        sendTo(ws, { type: 'info', payload: { message: 'لاگ‌ها پاک شد' } });
        return;
      }
      if (action === 'reset_world') {
        world = createEmptyWorld();
        sessions.clear();
        globalPhase = 'peace';
        warEndTime = null;
        globalMessage = '🔄 سرور توسط ادمین ریست شد';
        audit('admin', 'ریست کامل سرور');
        dirty = true;
        saveWorld();
        broadcastAll({ type: 'global_update', payload: getGlobalState() });
        // kick everyone to home
        for (const client of wss.clients) {
          client.countryId = null;
          client.playerName = null;
          client.sessionToken = null;
          sendTo(client, { type: 'world_reset' });
          sendTo(client, { type: 'state_update', payload: { public: getPublicState(!!client.isAdmin), private: null } });
        }
        return;
      }

      if (action === 'rename_country') {
        const cid = payload.countryId;
        const newName = (payload.name || '').trim().slice(0, 18);
        if (cid >= 0 && cid < 20 && newName) {
          world.countries[cid].name = newName;
          addLog(`ادمین نام کشور را به ${newName} تغییر داد`);
        }
      }

      if (action === 'rename_owner') {
        const cid = payload.countryId;
        const newOwner = (payload.name || '').trim().slice(0, 20);
        if (cid >= 0 && cid < 20 && world.countries[cid].ownerName) {
          const old = world.countries[cid].ownerName;
          world.countries[cid].ownerName = newOwner || null;
          addLog(`ادمین نام بازیکن ${old} را به ${newOwner || '—'} تغییر داد`);
        }
      }

      if (action === 'set_phase') {
        globalPhase = payload.phase === 'war' ? 'war' : 'peace';
        warEndTime = null;
        globalMessage = globalPhase === 'war' ? '⚔️ فاز جنگ شروع شد!' : '🕊️ فاز صلح اعلام شد.';
      }
      if (action === 'start_timed_war') {
        const minutes = Math.max(1, Math.min(180, parseInt(payload.minutes) || 30));
        globalPhase = 'timed_war';
        warEndTime = Date.now() + minutes * 60 * 1000;
        globalMessage = `⚔️ جنگ زمان‌دار (${minutes} دقیقه)`;
      }
      if (action === 'set_message') globalMessage = (payload.text || '').slice(0, 200);
      if (action === 'clear_message') globalMessage = '';

      if (action === 'give_resource') {
        const cid = payload.countryId;
        const resType = payload.resType || 'money';
        const amount = parseInt(payload.amount) || 0;
        if (cid >= 0 && cid < 20 && ['money','oil','metal','food'].includes(resType) && amount) {
          const r = ensureRes(world.countries[cid]);
          r[resType] = Math.max(0, (r[resType] || 0) + amount);
          world.countries[cid].money = r.money;
          addLog(`ادمین به ${world.countries[cid].name} ${amount} ${resType} داد/گرفت`);
        }
      }

      if (action === 'give_nuke') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) { world.countries[cid].hasNuke = true; addLog(`☢️ ادمین به ${world.countries[cid].name} بمب اتم داد`); }
      }
      if (action === 'remove_nuke') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) { world.countries[cid].hasNuke = false; addLog(`ادمین بمب اتم ${world.countries[cid].name} را گرفت`); }
      }

      if (action === 'give_money') {
        const cid = payload.countryId;
        const amount = Math.abs(parseInt(payload.amount) || 0);
        if (cid >= 0 && cid < 20 && amount) {
          const r = ensureRes(world.countries[cid]);
          r.money += amount;
          world.countries[cid].money = r.money;
          addLog(`ادمین به ${world.countries[cid].name} مبلغ ${amount} داد`);
        }
      }
      if (action === 'take_money') {
        const cid = payload.countryId;
        const amount = Math.abs(parseInt(payload.amount) || 0);
        if (cid >= 0 && cid < 20 && amount) {
          const r = ensureRes(world.countries[cid]);
          r.money = Math.max(0, r.money - amount);
          world.countries[cid].money = r.money;
          addLog(`ادمین از ${world.countries[cid].name} مبلغ ${amount} گرفت`);
        }
      }

      if (action === 'give_unit') {
        const cid = payload.countryId;
        const unitType = payload.unitType;
        const count = Math.abs(parseInt(payload.count) || 1);
        if (cid >= 0 && cid < 20 && UNITS[unitType] && unitType !== 'nuke') {
          addTroopsToFirst(world.countries[cid], unitType, count);
          addLog(`ادمین به ${world.countries[cid].name} ${count} ${UNITS[unitType].name} داد`);
        }
      }
      if (action === 'take_unit') {
        const cid = payload.countryId;
        const unitType = payload.unitType;
        const count = Math.abs(parseInt(payload.count) || 1);
        if (cid >= 0 && cid < 20 && UNITS[unitType]) {
          removeTroops(world.countries[cid], unitType, count);
          addLog(`ادمین از ${world.countries[cid].name} ${count} ${UNITS[unitType].name} گرفت`);
        }
      }

      if (action === 'give_building') {
        const cid = payload.countryId;
        const buildingType = payload.buildingType;
        const count = Math.abs(parseInt(payload.count) || 1);
        if (cid >= 0 && cid < 20 && BUILDINGS[buildingType]) {
          const c = world.countries[cid];
          if (c.states.length) {
            const st = c.states[0];
            if (!st.buildings) st.buildings = {};
            st.buildings[buildingType] = (st.buildings[buildingType] || 0) + count;
            addLog(`ادمین به ${c.name} ${count} ${BUILDINGS[buildingType].name} داد`);
          }
        }
      }
      if (action === 'take_building') {
        const cid = payload.countryId;
        const buildingType = payload.buildingType;
        const count = Math.abs(parseInt(payload.count) || 1);
        if (cid >= 0 && cid < 20 && BUILDINGS[buildingType]) {
          const c = world.countries[cid];
          let left = count;
          for (const st of c.states) {
            if (left <= 0) break;
            const have = (st.buildings && st.buildings[buildingType]) || 0;
            const take = Math.min(have, left);
            if (take > 0) {
              st.buildings[buildingType] = have - take;
              if (st.buildings[buildingType] <= 0) delete st.buildings[buildingType];
              left -= take;
            }
          }
          addLog(`ادمین از ${c.name} ${count - left} ${BUILDINGS[buildingType].name} گرفت`);
        }
      }

      if (action === 'un_statement') {
        const text = (payload.text || '').trim().slice(0, 300);
        if (text) {
          world.statements.push({ from: 'سازمان ملل', fromType: 'un', text, time: Date.now() });
          addLog(`🇺🇳 سازمان ملل بیانیه داد`);
        }
      }
      if (action === 'set_statement_limit') {
        dailyStatementLimit = Math.max(1, Math.min(50, parseInt(payload.limit) || 8));
        addLog(`ادمین سقف بیانیه روزانه را ${dailyStatementLimit} کرد`);
      }
      if (action === 'change_admin_password') {
        const np = (payload.password || '').trim();
        if (np.length < 4) {
          sendTo(ws, { type: 'error', payload: { message: 'رمز ادمین حداقل ۴ کاراکتر' } });
          return;
        }
        saveAdminPassword(np);
        sendTo(ws, { type: 'info', payload: { message: 'رمز ادمین عوض شد' } });
        addLog('رمز ادمین تغییر کرد');
        audit('security', 'تغییر رمز ادمین');
      }

      markDirty();
      broadcastAll({ type: 'global_update', payload: getGlobalState() });
      broadcastState();
      saveWorld();
      return;
    }

    if (type === 'join') {
      const name = (payload.name || '').trim().slice(0, 20);
      const password = (payload.password || '').trim();
      const countryId = payload.countryId;
      if (!name) return sendTo(ws, { type: 'error', payload: { message: 'اسم وارد کن' } });
      if (!password || password.length < 3) return sendTo(ws, { type: 'error', payload: { message: 'رمز حداقل ۳ کاراکتر' } });
      if (countryId < 0 || countryId > 19) return sendTo(ws, { type: 'error', payload: { message: 'کشور نامعتبر' } });

      const currentPlayers = [...wss.clients].filter(c => c.countryId != null).length;
      if (currentPlayers >= MAX_PLAYERS) return sendTo(ws, { type: 'error', payload: { message: 'سرور پر است' } });

      const country = world.countries[countryId];
      if (country.ownerName || country.conquered || country.states.length === 0) {
        return sendTo(ws, { type: 'error', payload: { message: 'این کشور قابل انتخاب نیست' } });
      }
      if (world.countries.find(c => c.ownerName === name)) {
        return sendTo(ws, { type: 'error', payload: { message: 'این اسم قبلاً استفاده شده' } });
      }

      country.ownerName = name;
      country.passwordHash = hashPass(password);
      country.name = payload.customName ? payload.customName.slice(0, 18) : country.originalName;
      country.money = START_MONEY;
      country.resources = { money: START_MONEY, oil: 80, metal: 80, food: 80 };
      country.lastIncomeAt = Date.now();
      country.conquered = false;
      country.conqueredBy = null;

      const token = issueSession(ws, countryId, name);
      addLog(`🏳️ ${name} کشور ${country.name} را گرفت`);
      markDirty(); saveWorld();

      sendTo(ws, {
        type: 'joined',
        payload: { countryId, token, public: getPublicState(false), private: getPrivateState(countryId) }
      });
      broadcastState();
    }

    if (type === 'login') {
      const name = (payload.name || '').trim();
      const password = (payload.password || '').trim();
      const country = world.countries.find(c => c.ownerName === name);
      if (!country) return sendTo(ws, { type: 'error', payload: { message: 'کشوری با این اسم پیدا نشد' } });
      if (country.banned) return sendTo(ws, { type: 'error', payload: { message: 'این حساب بن شده است' } });
      if (country.states.length === 0) return sendTo(ws, { type: 'error', payload: { message: 'کشور شما فتح شده است' } });
      if (!country.passwordHash || country.passwordHash !== hashPass(password)) {
        return sendTo(ws, { type: 'error', payload: { message: 'رمز اشتباه است' } });
      }
      healCountry(country);
      const token = issueSession(ws, country.id, name);
      processIncomes();
      sendTo(ws, {
        type: 'joined',
        payload: { countryId: country.id, token, public: getPublicState(!!ws.isAdmin), private: getPrivateState(country.id) }
      });
    }

    if (type === 'action' && ws.countryId != null) {
      const country = world.countries[ws.countryId];
      if (!country || country.ownerName !== ws.playerName) return;
      if (country.banned) return sendTo(ws, { type: 'error', payload: { message: 'حساب شما بن است' } });
      if (country.frozen) return sendTo(ws, { type: 'error', payload: { message: 'کشور شما توسط ادمین قفل شده' } });
      if (country.states.length === 0) return sendTo(ws, { type: 'error', payload: { message: 'کشور شما فتح شده' } });

      const action = payload.action;

      if (action === 'build') {
        const { stateIndex, buildingType } = payload;
        if (!BUILDINGS[buildingType] || stateIndex < 0 || stateIndex >= country.states.length) return;
        const cost = BUILDINGS[buildingType].cost;
        if (!canAfford(country, cost)) return sendTo(ws, { type: 'error', payload: { message: 'منابع کافی نداری' } });
        payCost(country, cost);
        const st = country.states[stateIndex];
        if (!st.buildings) st.buildings = {};
        st.buildings[buildingType] = (st.buildings[buildingType] || 0) + 1;
        addLog(`🏗 ${country.name} یک ${BUILDINGS[buildingType].name} ساخت`);
      }

      else if (action === 'train') {
        const { stateIndex, unitType, count } = payload;
        if (!UNITS[unitType] || unitType === 'nuke' || count < 1 || count > 30) return;
        if (stateIndex < 0 || stateIndex >= country.states.length) return;
        const unitCost = UNITS[unitType].cost;
        const cost = typeof unitCost === 'number'
          ? unitCost * count
          : { money: (unitCost.money||0)*count, oil:(unitCost.oil||0)*count, metal:(unitCost.metal||0)*count, food:(unitCost.food||0)*count };
        if (!canAfford(country, cost)) return sendTo(ws, { type: 'error', payload: { message: 'منابع کافی نداری' } });
        payCost(country, cost);
        const st = country.states[stateIndex];
        if (!st.troops) st.troops = {};
        st.troops[unitType] = (st.troops[unitType] || 0) + count;
        addLog(`⚔ ${country.name} ${count} ${UNITS[unitType].name} ساخت`);
      }

      else if (action === 'attack') {
        if (!isWarAllowed()) return sendTo(ws, { type: 'error', payload: { message: 'فاز صلح است' } });
        const { targetId, unitType, count, targetType } = payload;
        if (!UNITS[unitType] || count < 1) return;
        const target = world.countries[targetId];
        if (!target || target.states.length === 0) return sendTo(ws, { type: 'error', payload: { message: 'هدف معتبر نیست' } });
        if (targetId === country.id) return;
        if (areAllies(country.id, targetId)) return sendTo(ws, { type: 'error', payload: { message: 'نمی‌توانی به متحد خودت حمله کنی' } });

        if (unitType === 'nuke') {
          if (!country.hasNuke) return sendTo(ws, { type: 'error', payload: { message: 'بمب اتم نداری' } });
          if (target.states.length > 0) {
            target.states.splice(Math.floor(Math.random() * target.states.length), 1);
            destroyTroops(target, 0.45);
            country.hasNuke = false;
            if (target.states.length === 0) {
              target.conquered = true;
              target.conqueredBy = country.name;
              target.ownerName = null;
              target.passwordHash = null;
              addLog(`☢️ ${country.name} با بمب اتم ${target.name} را نابود و فتح کرد!`);
            } else {
              addLog(`☢️ ${country.name} با بمب اتم به ${target.name} حمله کرد!`);
            }
          }
          markDirty(); broadcastState(); saveWorld();
          return;
        }

        if (['tank','artillery','soldier','special','heavy_tank','rocket_art'].includes(unitType)) {
          const neighbors = NEIGHBORS[country.id] || [];
          if (!neighbors.includes(targetId)) {
            return sendTo(ws, { type: 'error', payload: { message: 'این نیرو فقط به همسایه حمله می‌کند' } });
          }
        }

        const available = getTotalTroops(country, unitType);
        if (available < count) return sendTo(ws, { type: 'error', payload: { message: 'نیروی کافی نداری' } });

        const atkPower = UNITS[unitType].attack * count;
        const defPower = getDefensePower(target);
        removeTroops(country, unitType, count);
        const ratio = atkPower / Math.max(defPower, 1);

        // Full conquest
        if ((targetType === 'conquer' || ratio >= 2.0) && ratio >= 1.6) {
          const taken = target.states.splice(0, target.states.length);
          for (const st of taken) { st.troops = {}; country.states.push(st); }
          target.conquered = true;
          target.conqueredBy = country.name;
          target.ownerName = null;
          target.passwordHash = null;
          target.money = 0;
          removeAlliancesOf(target.id);
          const survivors = Math.max(0, Math.floor(count * 0.45));
          addTroopsToFirst(country, unitType, survivors);
          addLog(`🏆 ${country.name} کشور ${target.name} را کاملاً فتح کرد!`);
        }
        else if (ratio > 1.15) {
          if (targetType === 'economy') {
            destroyBuildings(target, Math.max(1, Math.floor(count / 2)));
            addLog(`💥 ${country.name} به اقتصاد ${target.name} آسیب زد`);
          } else {
            destroyTroops(target, 0.25 + Math.min(0.35, ratio * 0.12));
            if (target.states.length > 1 && ratio > 1.35) {
              const stolen = target.states.splice(Math.floor(Math.random() * target.states.length), 1)[0];
              stolen.troops = {};
              country.states.push(stolen);
              addLog(`🎉 ${country.name} ایالتی از ${target.name} گرفت`);
            } else {
              addLog(`⚔ ${country.name} به نیروهای ${target.name} آسیب زد`);
            }
          }
          addTroopsToFirst(country, unitType, Math.max(0, Math.floor(count * (0.4 + Math.min(0.25, ratio * 0.08)))));
        }
        else if (ratio > 0.75) {
          destroyTroops(target, 0.12);
          addTroopsToFirst(country, unitType, Math.max(0, Math.floor(count * 0.3)));
          addLog(`⚔ نبرد سخت بین ${country.name} و ${target.name}`);
        }
        else {
          addTroopsToFirst(country, unitType, Math.max(0, Math.floor(count * 0.15)));
          addLog(`❌ حمله ${country.name} به ${target.name} شکست خورد`);
        }
      }



      else if (action === 'propose_trade') {
        const toId = parseInt(payload.targetId);
        const give = payload.give || {};
        const want = payload.want || {};
        const target = world.countries[toId];
        if (!target || !target.ownerName || toId === country.id) {
          return sendTo(ws, { type: 'error', payload: { message: 'طرف معامله معتبر نیست' } });
        }
        const giveClean = {};
        const wantClean = {};
        let giveTotal = 0, wantTotal = 0;
        for (const k of ['money', 'oil', 'metal', 'food']) {
          const g = Math.max(0, parseInt(give[k]) || 0);
          const w = Math.max(0, parseInt(want[k]) || 0);
          if (g > 0) { giveClean[k] = g; giveTotal += g; }
          if (w > 0) { wantClean[k] = w; wantTotal += w; }
        }
        if (giveTotal <= 0 && wantTotal <= 0) {
          return sendTo(ws, { type: 'error', payload: { message: 'معامله خالی است' } });
        }
        if (!canAfford(country, giveClean)) {
          return sendTo(ws, { type: 'error', payload: { message: 'منابع پیشنهادی را نداری' } });
        }
        // limit pending offers per pair
        world.tradeOffers = world.tradeOffers || [];
        const pending = world.tradeOffers.filter(t => t.fromId === country.id && t.toId === toId);
        if (pending.length >= 3) {
          return sendTo(ws, { type: 'error', payload: { message: 'بیش از ۳ پیشنهاد باز به این کشور نداری' } });
        }
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        world.tradeOffers.push({
          id, fromId: country.id, toId, give: giveClean, want: wantClean, time: Date.now()
        });
        addLog(`📦 ${country.name} به ${target.name} پیشنهاد معامله داد`);
      }

      else if (action === 'accept_trade') {
        const offerId = payload.offerId;
        world.tradeOffers = world.tradeOffers || [];
        const idx = world.tradeOffers.findIndex(t => t.id === offerId && t.toId === country.id);
        if (idx < 0) return sendTo(ws, { type: 'error', payload: { message: 'پیشنهاد پیدا نشد' } });
        const offer = world.tradeOffers[idx];
        const from = world.countries[offer.fromId];
        if (!from || !from.ownerName) {
          world.tradeOffers.splice(idx, 1);
          return sendTo(ws, { type: 'error', payload: { message: 'کشور مبدأ دیگر معتبر نیست' } });
        }
        if (!canAfford(from, offer.give)) {
          world.tradeOffers.splice(idx, 1);
          return sendTo(ws, { type: 'error', payload: { message: 'طرف مقابل منابع کافی ندارد؛ پیشنهاد لغو شد' } });
        }
        if (!canAfford(country, offer.want)) {
          return sendTo(ws, { type: 'error', payload: { message: 'منابع درخواستی او را نداری' } });
        }
        // execute swap
        payCost(from, offer.give);
        addRes(country, offer.give, 1);
        payCost(country, offer.want);
        addRes(from, offer.want, 1);
        world.tradeOffers.splice(idx, 1);
        addLog(`✅ معامله بین ${from.name} و ${country.name} انجام شد`);
      }

      else if (action === 'reject_trade') {
        const offerId = payload.offerId;
        const before = (world.tradeOffers || []).length;
        world.tradeOffers = (world.tradeOffers || []).filter(t => !(t.id === offerId && t.toId === country.id));
        if (world.tradeOffers.length === before) {
          return sendTo(ws, { type: 'error', payload: { message: 'پیشنهاد پیدا نشد' } });
        }
        addLog(`❌ ${country.name} یک پیشنهاد معامله را رد کرد`);
      }

      else if (action === 'cancel_trade') {
        const offerId = payload.offerId;
        world.tradeOffers = (world.tradeOffers || []).filter(t => !(t.id === offerId && t.fromId === country.id));
      }

      else if (action === 'propose_alliance') {
        const toId = parseInt(payload.targetId);
        const target = world.countries[toId];
        if (!target || !target.ownerName || toId === country.id) {
          return sendTo(ws, { type: 'error', payload: { message: 'هدف اتحاد معتبر نیست' } });
        }
        if (areAllies(country.id, toId)) {
          return sendTo(ws, { type: 'error', payload: { message: 'همین الان متحد هستید' } });
        }
        const exists = (world.allianceRequests || []).some(r =>
          (r.fromId === country.id && r.toId === toId) || (r.fromId === toId && r.toId === country.id)
        );
        if (exists) return sendTo(ws, { type: 'error', payload: { message: 'درخواست اتحاد قبلاً ثبت شده' } });
        if (!world.allianceRequests) world.allianceRequests = [];
        world.allianceRequests.push({ fromId: country.id, toId, time: Date.now() });
        addLog(`🤝 ${country.name} به ${target.name} پیشنهاد اتحاد داد`);
      }

      else if (action === 'accept_alliance') {
        const fromId = parseInt(payload.fromId);
        const idx = (world.allianceRequests || []).findIndex(r => r.fromId === fromId && r.toId === country.id);
        if (idx < 0) return sendTo(ws, { type: 'error', payload: { message: 'درخواستی پیدا نشد' } });
        world.allianceRequests.splice(idx, 1);
        if (!world.alliances) world.alliances = [];
        world.alliances = world.alliances.filter(al => !(al.members.includes(country.id) && al.members.includes(fromId)));
        world.alliances.push({ members: [fromId, country.id], formedAt: Date.now() });
        const other = world.countries[fromId];
        addLog(`🤝 اتحاد بین ${country.name} و ${other ? other.name : fromId} تشکیل شد`);
      }

      else if (action === 'reject_alliance') {
        const fromId = parseInt(payload.fromId);
        world.allianceRequests = (world.allianceRequests || []).filter(r => !(r.fromId === fromId && r.toId === country.id));
        const other = world.countries[fromId];
        addLog(`❌ ${country.name} پیشنهاد اتحاد ${other ? other.name : ''} را رد کرد`);
      }

      else if (action === 'leave_alliance') {
        const otherId = parseInt(payload.targetId);
        const before = (world.alliances || []).length;
        world.alliances = (world.alliances || []).filter(al => !(al.members.includes(country.id) && al.members.includes(otherId)));
        if (world.alliances.length === before) {
          return sendTo(ws, { type: 'error', payload: { message: 'اتحادی پیدا نشد' } });
        }
        const other = world.countries[otherId];
        addLog(`🔓 ${country.name} اتحاد با ${other ? other.name : otherId} را ترک کرد`);
      }

      else if (action === 'transfer') {
        const resType = payload.resType || 'money';
        const amt = parseInt(payload.amount);
        if (!amt || amt < 1) return;
        if (!['money','oil','metal','food'].includes(resType)) return;
        const r = ensureRes(country);
        if ((r[resType] || 0) < amt) return sendTo(ws, { type: 'error', payload: { message: 'منابع کافی نداری' } });
        const target = world.countries[payload.targetId];
        if (!target || !target.ownerName) return sendTo(ws, { type: 'error', payload: { message: 'هدف معتبر نیست' } });
        const tr = ensureRes(target);
        r[resType] -= amt;
        tr[resType] = (tr[resType] || 0) + amt;
        country.money = r.money;
        target.money = tr.money;
        const labels = { money:'پول', oil:'نفت', metal:'فلز', food:'غذا' };
        addLog(`💸 ${country.name} ${amt} ${labels[resType]} به ${target.name} فرستاد`);
      }

      else if (action === 'statement') {
        const text = (payload.text || '').trim().slice(0, 300);
        if (!text) return;
        resetDailyIfNeeded(country);
        if (country.statementsToday >= dailyStatementLimit) {
          return sendTo(ws, { type: 'error', payload: { message: `سقف بیانیه روزانه پر شده` } });
        }
        country.statementsToday += 1;
        world.statements.push({ from: country.name, fromType: 'country', text, time: Date.now() });
        addLog(`📢 ${country.name} بیانیه داد`);
      }

      else if (action === 'change_password') {
        const newPass = (payload.password || '').trim();
        if (newPass.length < 3) return sendTo(ws, { type: 'error', payload: { message: 'رمز حداقل ۳ کاراکتر' } });
        country.passwordHash = hashPass(newPass);
        sendTo(ws, { type: 'info', payload: { message: 'رمز عوض شد' } });
      }

      markDirty();
      broadcastState();
      saveWorld();
    }
    } catch (err) {
      logSystemError('ws.handler', err, { type: msg && msg.type, player: ws.playerName || null });
      try { sendTo(ws, { type: 'error', payload: { message: 'خطای سیستمی رخ داد' } }); } catch (e) {}
    }
  });

  ws.on('close', () => {});
  ws.on('error', (err) => { logSystemError('ws.socket', err); });
});

setInterval(() => {
  if (globalPhase === 'timed_war' && warEndTime && Date.now() >= warEndTime) {
    globalPhase = 'peace';
    warEndTime = null;
    globalMessage = '🕊️ زمان جنگ تمام شد.';
    broadcastAll({ type: 'global_update', payload: getGlobalState() });
  }
}, 5000);

process.on('SIGINT', () => { dirty = true; saveWorld(); saveAudit(); saveSystemErrors(); process.exit(0); });
process.on('SIGTERM', () => { dirty = true; saveWorld(); saveAudit(); saveSystemErrors(); process.exit(0); });

process.on('uncaughtException', (err) => {
  logSystemError('uncaughtException', err);
});
process.on('unhandledRejection', (reason) => {
  logSystemError('unhandledRejection', reason instanceof Error ? reason : new Error(String(reason)));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀 Country War on http://localhost:${PORT}`);
  console.log(`🔐 Admin: ${ADMIN_PASSWORD}\n`);
});
