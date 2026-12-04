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

// ==================== CONFIG ====================
const ADMIN_PASSWORD = "adminmkoskesh26";
const MAX_PLAYERS = 50;
const SAVE_FILE = path.join(__dirname, 'world.json');
const SAVE_TEMP = path.join(__dirname, 'world.tmp.json');
const MAX_LOG = 200;
const DEFAULT_DAILY_STATEMENTS = 8;
const INCOME_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

// ==================== DATA ====================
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
  mine:      { name: "معدن",       cost: 800,  income: 120 },
  refinery:  { name: "پالایشگاه",  cost: 1500, income: 250 },
  factory:   { name: "کارخانه",    cost: 2200, income: 180 },
  power:     { name: "نیروگاه",    cost: 1100, income: 90  },
  bank:      { name: "بانک",       cost: 3000, income: 350 },
  trade:     { name: "مرکز تجارت", cost: 2800, income: 300 },
  defense:   { name: "پدافند",     cost: 2000, income: 0, defense: 80 } // پدافند
};

const UNITS = {
  tank:      { name: "تانک",      cost: 600,  attack: 40, defense: 50 },
  fighter:   { name: "جنگنده",    cost: 900,  attack: 55, defense: 30 },
  missile:   { name: "موشک",      cost: 1400, attack: 90, defense: 10 },
  artillery: { name: "توپخانه",   cost: 1100, attack: 70, defense: 25 },
  nuke:      { name: "بمب اتم",   cost: 0,    attack: 500, defense: 0 }
};

// ==================== WORLD ====================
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
      money: 5000,
      states: stateNames.map(n => ({ name: n, buildings: {}, troops: {} })),
      hasNuke: false,
      statementsToday: 0,
      lastStatementDay: "",
      lastIncomeAt: Date.now()
    });
  }
  return {
    countries,
    log: ["🌍 جهان ساخته شد"],
    statements: [],
    lastGlobalIncome: Date.now()
  };
}

function loadWorld() {
  try {
    if (fs.existsSync(SAVE_FILE)) {
      const data = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
      if (!data.statements) data.statements = [];
      if (!data.lastGlobalIncome) data.lastGlobalIncome = Date.now();
      for (const c of data.countries) {
        if (c.statementsToday === undefined) c.statementsToday = 0;
        if (!c.lastStatementDay) c.lastStatementDay = "";
        if (!c.lastIncomeAt) c.lastIncomeAt = Date.now();
        if (c.passwordHash === undefined) c.passwordHash = null;
      }
      console.log('✅ World loaded');
      return data;
    }
  } catch (e) {
    console.log('Load failed, new world:', e.message);
  }
  return createEmptyWorld();
}

function saveWorld() {
  if (!dirty) return;
  try {
    if (world.log.length > MAX_LOG) world.log = world.log.slice(-MAX_LOG);
    if (world.statements.length > 100) world.statements = world.statements.slice(-100);
    fs.writeFileSync(SAVE_TEMP, JSON.stringify(world));
    fs.renameSync(SAVE_TEMP, SAVE_FILE);
    dirty = false;
  } catch (e) {
    console.error('Save error:', e.message);
  }
}

function markDirty() { dirty = true; }

world = loadWorld();
setInterval(saveWorld, 20000);

// ==================== INCOME (Daily automatic) ====================
function getCountryIncome(c) {
  let total = 0;
  for (const s of c.states) {
    total += 50;
    for (const [t, n] of Object.entries(s.buildings || {})) {
      if (BUILDINGS[t]) total += BUILDINGS[t].income * n;
    }
  }
  return total;
}

function processIncomes() {
  const now = Date.now();
  let any = false;
  for (const c of world.countries) {
    if (!c.ownerName) continue;
    if (now - (c.lastIncomeAt || 0) >= INCOME_INTERVAL_MS) {
      const income = getCountryIncome(c);
      c.money += income;
      c.lastIncomeAt = now;
      addLog(`💰 درآمد روزانه ${c.name}: +${income}`);
      any = true;
    }
  }
  if (any) {
    markDirty();
    broadcastState();
    saveWorld();
  }
}

// Check every 5 minutes
setInterval(processIncomes, 5 * 60 * 1000);

// ==================== HELPERS ====================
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
    phase: globalPhase,
    warEndTime,
    warAllowed: isWarAllowed(),
    message: globalMessage,
    dailyLimit: dailyStatementLimit,
    serverTime: Date.now()
  };
}

function getMilitaryPower(c) {
  let power = 0;
  for (const s of c.states) {
    for (const [t, n] of Object.entries(s.troops || {})) {
      if (UNITS[t]) power += Math.floor((UNITS[t].attack + UNITS[t].defense) / 2) * n;
    }
    // پدافند ساختمان
    const defBuildings = (s.buildings && s.buildings.defense) || 0;
    if (defBuildings > 0) power += defBuildings * 80;
  }
  if (c.hasNuke) power += 200;
  return power;
}

function getDefensePower(c) {
  let def = 30; // base
  for (const s of c.states) {
    for (const [t, n] of Object.entries(s.troops || {})) {
      if (UNITS[t]) def += UNITS[t].defense * n;
    }
    const defBuildings = (s.buildings && s.buildings.defense) || 0;
    def += defBuildings * 80;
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
}

function destroyBuildings(c, count) {
  let left = count;
  for (const s of c.states) {
    if (left <= 0) break;
    if (!s.buildings) continue;
    for (const key of Object.keys(s.buildings)) {
      if (left <= 0) break;
      if (key === 'defense') continue;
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
      s.troops[key] = have - loss;
      if (s.troops[key] <= 0) delete s.troops[key];
    }
  }
}

function resetDailyIfNeeded(c) {
  const today = todayKey();
  if (c.lastStatementDay !== today) {
    c.statementsToday = 0;
    c.lastStatementDay = today;
  }
}

// Public view: limited info (fog of war)
function getPublicState(isAdmin = false) {
  return {
    countries: world.countries.map(c => {
      const base = {
        id: c.id,
        originalName: c.originalName,
        name: c.name,
        ownerName: c.ownerName,
        numStates: c.states.length,
        taken: !!c.ownerName,
        hasNuke: isAdmin ? !!c.hasNuke : undefined
      };
      if (isAdmin) {
        base.money = c.money;
        base.military = getMilitaryPower(c);
        base.income = getCountryIncome(c);
        base.states = c.states;
        base.hasNuke = !!c.hasNuke;
      }
      return base;
    }),
    log: world.log.slice(-30),
    statements: world.statements.slice(-50),
    playerCount: [...wss.clients].filter(c => c.countryId != null).length,
    global: getGlobalState()
  };
}

function getPrivateState(countryId) {
  if (countryId == null) return null;
  const c = world.countries[countryId];
  if (!c) return null;
  resetDailyIfNeeded(c);
  return {
    money: c.money,
    states: c.states,
    income: getCountryIncome(c),
    military: getMilitaryPower(c),
    defense: getDefensePower(c),
    neighbors: NEIGHBORS[countryId] || [],
    hasNuke: !!c.hasNuke,
    statementsToday: c.statementsToday,
    statementsLeft: Math.max(0, dailyStatementLimit - c.statementsToday),
    nextIncomeIn: Math.max(0, INCOME_INTERVAL_MS - (Date.now() - (c.lastIncomeAt || 0)))
  };
}

function broadcastAll(data) {
  const msg = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

function sendTo(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}

function broadcastState() {
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      sendTo(client, {
        type: 'state_update',
        payload: {
          public: getPublicState(!!client.isAdmin),
          private: getPrivateState(client.countryId)
        }
      });
    }
  }
}

function addLog(text) {
  world.log.push(text);
  markDirty();
}

// ==================== WEBSOCKET ====================
wss.on('connection', (ws) => {
  ws.id = Math.random().toString(36).slice(2);
  ws.countryId = null;
  ws.playerName = null;
  ws.isAdmin = false;

  sendTo(ws, { type: 'global_update', payload: getGlobalState() });
  sendTo(ws, { type: 'state_update', payload: { public: getPublicState(false), private: null } });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const { type, payload } = msg;

    // ----- ADMIN LOGIN -----
    if (type === 'admin_login') {
      if (payload.password === ADMIN_PASSWORD) {
        ws.isAdmin = true;
        sendTo(ws, { type: 'admin_ok', payload: { global: getGlobalState() } });
        // send full data
        sendTo(ws, {
          type: 'state_update',
          payload: { public: getPublicState(true), private: getPrivateState(ws.countryId) }
        });
      } else {
        sendTo(ws, { type: 'error', payload: { message: 'رمز ادمین اشتباه است' } });
      }
      return;
    }

    // ----- ADMIN ACTIONS -----
    if (type === 'admin_action' && ws.isAdmin) {
      const action = payload.action;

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

      if (action === 'give_nuke') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          world.countries[cid].hasNuke = true;
          addLog(`☢️ ادمین به ${world.countries[cid].name} بمب اتم داد`);
        }
      }
      if (action === 'remove_nuke') {
        const cid = payload.countryId;
        if (cid >= 0 && cid < 20) {
          world.countries[cid].hasNuke = false;
          addLog(`ادمین بمب اتم ${world.countries[cid].name} را گرفت`);
        }
      }

      // دادن پول
      if (action === 'give_money') {
        const cid = payload.countryId;
        const amount = parseInt(payload.amount) || 0;
        if (cid >= 0 && cid < 20 && amount !== 0) {
          world.countries[cid].money = Math.max(0, world.countries[cid].money + amount);
          addLog(`ادمین به ${world.countries[cid].name} مبلغ ${amount} ${amount > 0 ? 'داد' : 'کم کرد'}`);
        }
      }

      // دادن واحد نظامی
      if (action === 'give_unit') {
        const cid = payload.countryId;
        const unitType = payload.unitType;
        const count = parseInt(payload.count) || 1;
        if (cid >= 0 && cid < 20 && UNITS[unitType] && unitType !== 'nuke') {
          const c = world.countries[cid];
          if (c.states.length > 0) {
            const st = c.states[0];
            if (!st.troops) st.troops = {};
            st.troops[unitType] = (st.troops[unitType] || 0) + count;
            addLog(`ادمین به ${c.name} تعداد ${count} ${UNITS[unitType].name} داد`);
          }
        }
      }

      // دادن ساختمان
      if (action === 'give_building') {
        const cid = payload.countryId;
        const buildingType = payload.buildingType;
        const count = parseInt(payload.count) || 1;
        if (cid >= 0 && cid < 20 && BUILDINGS[buildingType]) {
          const c = world.countries[cid];
          if (c.states.length > 0) {
            const st = c.states[0];
            if (!st.buildings) st.buildings = {};
            st.buildings[buildingType] = (st.buildings[buildingType] || 0) + count;
            addLog(`ادمین به ${c.name} تعداد ${count} ${BUILDINGS[buildingType].name} داد`);
          }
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
      }

      // حذف بیانیه
      if (action === 'delete_statement') {
        const idx = payload.index;
        if (typeof idx === 'number' && idx >= 0 && idx < world.statements.length) {
          world.statements.splice(idx, 1);
          markDirty();
        }
      }

      markDirty();
      broadcastAll({ type: 'global_update', payload: getGlobalState() });
      broadcastState();
      saveWorld();
      return;
    }

    // ----- JOIN (new country claim) -----
    if (type === 'join') {
      const name = (payload.name || '').trim().slice(0, 20);
      const password = (payload.password || '').trim();
      const countryId = payload.countryId;

      if (!name) return sendTo(ws, { type: 'error', payload: { message: 'اسم وارد کن' } });
      if (!password || password.length < 3) return sendTo(ws, { type: 'error', payload: { message: 'رمز حداقل ۳ کاراکتر' } });
      if (countryId < 0 || countryId > 19) return sendTo(ws, { type: 'error', payload: { message: 'کشور نامعتبر' } });

      const currentPlayers = [...wss.clients].filter(c => c.countryId != null).length;
      if (currentPlayers >= MAX_PLAYERS) {
        return sendTo(ws, { type: 'error', payload: { message: 'سرور پر است' } });
      }

      const country = world.countries[countryId];
      if (country.ownerName) {
        return sendTo(ws, { type: 'error', payload: { message: 'این کشور گرفته شده' } });
      }

      const existing = world.countries.find(c => c.ownerName === name);
      if (existing) {
        return sendTo(ws, { type: 'error', payload: { message: 'این اسم قبلاً استفاده شده' } });
      }

      country.ownerName = name;
      country.passwordHash = hashPass(password);
      country.name = payload.customName ? payload.customName.slice(0, 18) : country.originalName;
      if (!country.money || country.money < 1000) country.money = 5500;
      country.lastIncomeAt = Date.now();

      ws.countryId = countryId;
      ws.playerName = name;

      addLog(`🏳️ ${name} کشور ${country.name} را گرفت`);
      markDirty();
      saveWorld();

      sendTo(ws, {
        type: 'joined',
        payload: { countryId, public: getPublicState(false), private: getPrivateState(countryId) }
      });
      broadcastState();
    }

    // ----- LOGIN (returning player) -----
    if (type === 'login') {
      const name = (payload.name || '').trim();
      const password = (payload.password || '').trim();
      const country = world.countries.find(c => c.ownerName === name);

      if (!country) {
        return sendTo(ws, { type: 'error', payload: { message: 'کشوری با این اسم پیدا نشد' } });
      }
      if (!country.passwordHash || country.passwordHash !== hashPass(password)) {
        return sendTo(ws, { type: 'error', payload: { message: 'رمز اشتباه است' } });
      }

      ws.countryId = country.id;
      ws.playerName = name;

      // process pending income
      processIncomes();

      sendTo(ws, {
        type: 'joined',
        payload: { countryId: country.id, public: getPublicState(!!ws.isAdmin), private: getPrivateState(country.id) }
      });
    }

    // ----- ACTIONS -----
    if (type === 'action' && ws.countryId != null) {
      const country = world.countries[ws.countryId];
      if (!country || country.ownerName !== ws.playerName) return;

      const action = payload.action;

      // Build
      if (action === 'build') {
        const { stateIndex, buildingType } = payload;
        if (!BUILDINGS[buildingType] || stateIndex < 0 || stateIndex >= country.states.length) return;
        const cost = BUILDINGS[buildingType].cost;
        if (country.money < cost) return sendTo(ws, { type: 'error', payload: { message: 'پول کافی نداری' } });
        country.money -= cost;
        const st = country.states[stateIndex];
        if (!st.buildings) st.buildings = {};
        st.buildings[buildingType] = (st.buildings[buildingType] || 0) + 1;
        addLog(`🏗 ${country.name} یک ${BUILDINGS[buildingType].name} ساخت`);
      }

      // Train
      else if (action === 'train') {
        const { stateIndex, unitType, count } = payload;
        if (!UNITS[unitType] || unitType === 'nuke' || count < 1 || count > 30) return;
        if (stateIndex < 0 || stateIndex >= country.states.length) return;
        const cost = UNITS[unitType].cost * count;
        if (country.money < cost) return sendTo(ws, { type: 'error', payload: { message: 'پول کافی نداری' } });
        country.money -= cost;
        const st = country.states[stateIndex];
        if (!st.troops) st.troops = {};
        st.troops[unitType] = (st.troops[unitType] || 0) + count;
        addLog(`⚔ ${country.name} ${count} ${UNITS[unitType].name} ساخت`);
      }

      // Attack
      else if (action === 'attack') {
        if (!isWarAllowed()) return sendTo(ws, { type: 'error', payload: { message: 'فاز صلح است' } });

        const { targetId, unitType, count, targetType } = payload; // targetType: 'military' | 'economy' | 'conquer'
        if (!UNITS[unitType] || count < 1) return;
        const target = world.countries[targetId];
        if (!target || target.states.length === 0) return;

        // Nuke
        if (unitType === 'nuke') {
          if (!country.hasNuke) return sendTo(ws, { type: 'error', payload: { message: 'بمب اتم نداری' } });
          if (target.states.length > 0) {
            target.states.splice(Math.floor(Math.random() * target.states.length), 1);
            destroyTroops(target, 0.5);
            country.hasNuke = false;
            addLog(`☢️ ${country.name} با بمب اتم به ${target.name} حمله کرد!`);
          }
          markDirty();
          broadcastState();
          saveWorld();
          return;
        }

        if (unitType === 'tank' || unitType === 'artillery') {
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

        // Full conquest if much stronger
        if ((targetType === 'conquer' || ratio > 2.0) && ratio > 1.5 && target.states.length > 0) {
          // Conquer: take all states
          const takenStates = target.states.splice(0, target.states.length);
          for (const st of takenStates) {
            st.troops = {};
            country.states.push(st);
          }
          // clear owner if no states left
          if (target.states.length === 0) {
            addLog(`🏆 ${country.name} کشور ${target.name} را کاملاً فتح کرد!`);
            target.ownerName = null;
            target.passwordHash = null;
            target.money = 0;
          } else {
            addLog(`🏆 ${country.name} بخش بزرگی از ${target.name} را فتح کرد`);
          }
        }
        else if (ratio > 1.2) {
          // Success - based on target type
          if (targetType === 'economy') {
            destroyBuildings(target, Math.max(1, Math.floor(count / 2)));
            addLog(`💥 ${country.name} به زیرساخت‌های اقتصادی ${target.name} آسیب زد`);
          } else {
            // military target (default)
            destroyTroops(target, 0.3 + Math.min(0.4, ratio * 0.15));
            if (target.states.length > 1 && ratio > 1.4) {
              const stolen = target.states.splice(Math.floor(Math.random() * target.states.length), 1)[0];
              stolen.troops = {};
              country.states.push(stolen);
              addLog(`🎉 ${country.name} ایالتی از ${target.name} گرفت`);
            } else {
              addLog(`⚔ ${country.name} به نیروهای ${target.name} آسیب زد`);
            }
          }
          // some survivors return
          const survivors = Math.max(0, Math.floor(count * (0.4 + Math.min(0.3, ratio * 0.1))));
          if (survivors > 0 && country.states.length > 0) {
            if (!country.states[0].troops) country.states[0].troops = {};
            country.states[0].troops[unitType] = (country.states[0].troops[unitType] || 0) + survivors;
          }
        }
        else if (ratio > 0.8) {
          const survivors = Math.max(0, Math.floor(count * 0.35));
          if (survivors > 0 && country.states.length > 0) {
            if (!country.states[0].troops) country.states[0].troops = {};
            country.states[0].troops[unitType] = (country.states[0].troops[unitType] || 0) + survivors;
          }
          destroyTroops(target, 0.15);
          addLog(`⚔ نبرد سخت بین ${country.name} و ${target.name}`);
        }
        else {
          const survivors = Math.max(0, Math.floor(count * 0.2));
          if (survivors > 0 && country.states.length > 0) {
            if (!country.states[0].troops) country.states[0].troops = {};
            country.states[0].troops[unitType] = (country.states[0].troops[unitType] || 0) + survivors;
          }
          addLog(`❌ حمله ${country.name} به ${target.name} شکست خورد`);
        }
      }

      // Transfer money
      else if (action === 'transfer') {
        const { targetId, amount } = payload;
        const amt = parseInt(amount);
        if (!amt || amt < 1) return;
        if (country.money < amt) return sendTo(ws, { type: 'error', payload: { message: 'پول کافی نداری' } });
        const target = world.countries[targetId];
        if (!target || !target.ownerName) return sendTo(ws, { type: 'error', payload: { message: 'کشور هدف معتبر نیست' } });
        country.money -= amt;
        target.money += amt;
        addLog(`💸 ${country.name} مبلغ ${amt} به ${target.name} فرستاد`);
      }

      // Statement
      else if (action === 'statement') {
        const text = (payload.text || '').trim().slice(0, 300);
        if (!text) return;
        resetDailyIfNeeded(country);
        if (country.statementsToday >= dailyStatementLimit) {
          return sendTo(ws, { type: 'error', payload: { message: `سقف بیانیه روزانه (${dailyStatementLimit}) پر شده` } });
        }
        country.statementsToday += 1;
        world.statements.push({ from: country.name, fromType: 'country', text, time: Date.now() });
        addLog(`📢 ${country.name} بیانیه داد`);
      }

      // Change own password
      else if (action === 'change_password') {
        const newPass = (payload.password || '').trim();
        if (newPass.length < 3) return sendTo(ws, { type: 'error', payload: { message: 'رمز حداقل ۳ کاراکتر' } });
        country.passwordHash = hashPass(newPass);
        sendTo(ws, { type: 'info', payload: { message: 'رمز با موفقیت عوض شد' } });
      }

      markDirty();
      broadcastState();
      saveWorld();
    }
  });

  ws.on('close', () => {});
});

// War timer
setInterval(() => {
  if (globalPhase === 'timed_war' && warEndTime && Date.now() >= warEndTime) {
    globalPhase = 'peace';
    warEndTime = null;
    globalMessage = '🕊️ زمان جنگ تمام شد.';
    broadcastAll({ type: 'global_update', payload: getGlobalState() });
  }
}, 5000);

process.on('SIGINT', () => { dirty = true; saveWorld(); process.exit(0); });
process.on('SIGTERM', () => { dirty = true; saveWorld(); process.exit(0); });

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀 Country War on http://localhost:${PORT}`);
  console.log(`🔐 Admin password: ${ADMIN_PASSWORD}\n`);
});
