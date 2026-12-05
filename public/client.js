let ws = null;
let myCountryId = null;
let myName = null;
let isAdmin = false;
let publicState = null;
let privateState = null;
let selectedCountryId = null;
let globalState = { phase: "peace", warAllowed: false };
let currentLang = localStorage.getItem('cw_lang') || 'fa';

const INCOME_MAP = { mine:120, refinery:250, factory:180, power:90, bank:350, trade:300, defense:0, bunker:0, aa:0, wall:0 };
const DEF_MAP = { defense:60, bunker:120, aa:90, wall:45 };

function t(key) {
  const fa = {
    free:'آزاد', taken:'اشغال', conquered:'فتح‌شده', online:'آنلاین',
    war_allowed:'حمله مجاز است', war_forbidden:'فاز صلح — حمله ممنوع',
    next_income:'درآمد بعدی حدوداً', hours:'ساعت دیگر'
  };
  const en = {
    free:'Free', taken:'Taken', conquered:'Conquered', online:'online',
    war_allowed:'Attacks allowed', war_forbidden:'Peace — no attacks',
    next_income:'Next income in ~', hours:'hours'
  };
  return (currentLang === 'fa' ? fa : en)[key] || key;
}

function toggleLang() {
  currentLang = currentLang === 'fa' ? 'en' : 'fa';
  localStorage.setItem('cw_lang', currentLang);
  document.documentElement.dir = currentLang === 'fa' ? 'rtl' : 'ltr';
  document.getElementById('lang-toggle').textContent = currentLang === 'fa' ? 'EN' : 'FA';
  updateGlobalBar();
  if (publicState) { renderHomeMap(); if (myCountryId != null) renderGame(); }
}

function fmtCost(cost) {
  if (typeof cost === 'number') return cost + '💰';
  const parts = [];
  if (cost.money) parts.push(cost.money + '💰');
  if (cost.oil) parts.push(cost.oil + '🛢');
  if (cost.metal) parts.push(cost.metal + '⚙️');
  if (cost.food) parts.push(cost.food + '🌾');
  return parts.join(' ') || '0';
}
function fmtProd(prod) {
  if (!prod) return '';
  const parts = [];
  if (prod.money) parts.push('+' + prod.money + '💰');
  if (prod.oil) parts.push('+' + prod.oil + '🛢');
  if (prod.metal) parts.push('+' + prod.metal + '⚙️');
  if (prod.food) parts.push('+' + prod.food + '🌾');
  return parts.length ? ' | ' + parts.join(' ') + '/روز' : '';
}
function getBuildings() {
  return {
    mine:{name:'معدن', cost:{money:800}, produce:{metal:400,money:400}},
    deep_mine:{name:'معدن عمیق', cost:{money:2200,metal:30,oil:10}, produce:{metal:1100,money:1100}},
    refinery:{name:'پالایشگاه', cost:{money:1500,metal:20}, produce:{oil:750,money:750}},
    oilrig:{name:'دکل نفتی', cost:{money:3500,metal:50,food:10}, produce:{oil:1750,money:1750}},
    factory:{name:'کارخانه', cost:{money:2200,metal:40,oil:10}, produce:{money:1100,metal:1100}},
    heavy_ind:{name:'صنایع سنگین', cost:{money:4500,metal:80,oil:30,food:10}, produce:{money:2250,metal:2250}},
    farm:{name:'مزرعه', cost:{money:900}, produce:{food:450,money:450}},
    agrihub:{name:'قطب کشاورزی', cost:{money:2800,metal:20,oil:10}, produce:{food:1400,money:1400}},
    power:{name:'نیروگاه', cost:{money:1100,metal:15}, produce:{oil:550,money:550}},
    solar:{name:'نیروگاه خورشیدی', cost:{money:2000,metal:40}, produce:{money:1000,oil:1000}},
    bank:{name:'بانک', cost:{money:3000}, produce:{money:1500}},
    stock:{name:'بورس', cost:{money:5000,metal:10,oil:10,food:10}, produce:{money:2500}},
    trade:{name:'مرکز تجارت', cost:{money:2800,metal:10,oil:10,food:10}, produce:{money:1400,food:1400}},
    port:{name:'بندر تجاری', cost:{money:4000,metal:40,oil:20,food:20}, produce:{money:2000,oil:2000,food:2000}},
    tech:{name:'مرکز فناوری', cost:{money:3800,metal:30,oil:20,food:10}, produce:{money:1900,metal:1900}},
    defense:{name:'پدافند سبک', cost:{money:1800,metal:30}, produce:{}, def:60},
    bunker:{name:'پناهگاه', cost:{money:3200,metal:50,food:10}, produce:{}, def:120},
    aa:{name:'پدافند هوایی', cost:{money:2500,metal:40,oil:15}, produce:{}, def:90},
    wall:{name:'دیوار دفاعی', cost:{money:1500,metal:25}, produce:{}, def:45},
    fortress:{name:'دژ نظامی', cost:{money:5000,metal:100,oil:20,food:20}, produce:{}, def:200},
    radar:{name:'رادار', cost:{money:2700,metal:35,oil:25}, produce:{}, def:70}
  };
}
function getUnits() {
  return {
    soldier:{name:'سرباز', cost:{money:200,metal:5,food:10}},
    special:{name:'نیروی ویژه', cost:{money:450,metal:15,oil:5,food:15}},
    tank:{name:'تانک', cost:{money:600,metal:40,oil:15,food:5}},
    heavy_tank:{name:'تانک سنگین', cost:{money:1200,metal:80,oil:30,food:10}},
    fighter:{name:'جنگنده', cost:{money:900,metal:30,oil:40,food:5}},
    bomber:{name:'بمب‌افکن', cost:{money:1600,metal:40,oil:70,food:10}},
    helicopter:{name:'هلیکوپتر', cost:{money:1100,metal:35,oil:45,food:8}},
    missile:{name:'موشک', cost:{money:1400,metal:25,oil:50}},
    cruise:{name:'موشک کروز', cost:{money:2200,metal:30,oil:80}},
    artillery:{name:'توپخانه', cost:{money:1100,metal:45,oil:20,food:5}},
    rocket_art:{name:'راکت‌انداز', cost:{money:1800,metal:55,oil:40,food:5}},
    navy:{name:'ناو', cost:{money:2500,metal:90,oil:60,food:20}},
    drone:{name:'پهپاد', cost:{money:800,metal:20,oil:25}}
  };
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${protocol}://${location.host}`);
  ws.onopen = () => {
    const token = localStorage.getItem('cw_token');
    if (token) send('restore_session', { token });
  };
  ws.onclose = () => setTimeout(connect, 2000);
  ws.onmessage = (e) => handleMessage(JSON.parse(e.data));
}
function send(type, payload = {}) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, payload }));
}

function handleMessage(msg) {
  const { type, payload } = msg;
  if (type === 'error') {
    const el = document.getElementById('home-error') || document.getElementById('admin-login-error');
    if (el) { el.textContent = payload.message; setTimeout(() => el.textContent = '', 4000); }
    else alert(payload.message);
    return;
  }
  if (type === 'info') { alert(payload.message); return; }
  if (type === 'session_invalid') {
    localStorage.removeItem('cw_token');
    return;
  }
  if (type === 'kicked') {
    localStorage.removeItem('cw_token');
    myCountryId = null;
    myName = null;
    privateState = null;
    alert(payload.message || 'اخراج شدی');
    document.getElementById('screen-game').classList.add('hidden');
    document.getElementById('screen-admin').classList.add('hidden');
    document.getElementById('screen-home').classList.remove('hidden');
    return;
  }
  if (type === 'world_reset') {
    localStorage.removeItem('cw_token');
    myCountryId = null;
    myName = null;
    privateState = null;
    document.getElementById('screen-game').classList.add('hidden');
    document.getElementById('screen-admin').classList.add('hidden');
    document.getElementById('screen-home').classList.remove('hidden');
    alert('سرور ریست شد');
    return;
  }
  if (type === 'global_update') { globalState = payload; updateGlobalBar(); return; }
  if (type === 'admin_system_errors') {
    const el = document.getElementById('admin-system-errors');
    if (!el) return;
    const errors = payload.errors || [];
    el.innerHTML = errors.length ? errors.map(e => {
      const t = new Date(e.time).toLocaleString('fa-IR');
      return `<div style="border-bottom:1px solid #eee;padding:5px 0">
        <span class="hint">[${t}] ${e.where || ''}</span><br>
        <strong style="color:#b91c1c">${e.message || ''}</strong>
        ${e.stack ? `<details><summary class="hint">جزئیات</summary><pre style="white-space:pre-wrap;font-size:0.72rem">${e.stack}</pre></details>` : ''}
      </div>`;
    }).join('') : '<div class="hint">خطایی ثبت نشده</div>';
    return;
  }
  if (type === 'admin_logs') {
    const el = document.getElementById('admin-logs');
    if (!el) return;
    const logs = payload.logs || [];
    el.innerHTML = logs.length ? logs.map(l => {
      const d = new Date(l.time);
      const t = d.toLocaleString('fa-IR');
      return `<div style="border-bottom:1px solid #eee;padding:4px 0"><span class="hint">[${t}] ${l.kind}</span><br>${l.message}</div>`;
    }).join('') : '<div class="hint">لاگی نیست</div>';
    return;
  }
  if (type === 'admin_ok') {
    isAdmin = true;
    globalState = payload.global;
    closeAdminModal();
    showAdminPanel();
    return;
  }
  if (type === 'joined') {
    myCountryId = payload.countryId;
    publicState = payload.public;
    privateState = payload.private;
    if (payload.token) localStorage.setItem('cw_token', payload.token);
    if (myName) localStorage.setItem('cw_name', myName);
    showGame();
  }
  if (type === 'state_update') {
    publicState = payload.public;
    if (payload.private) privateState = payload.private;
    if (payload.public?.global) { globalState = payload.public.global; updateGlobalBar(); }
    if (myCountryId != null) renderGame();
    else renderHomeMap();
    if (isAdmin) { populateAdminCountrySelect(); renderAdminStatements(); renderAdminPlayers(); }
  }
}

function updateGlobalBar() {
  const ind = document.getElementById('phase-indicator');
  const timer = document.getElementById('war-timer');
  if (globalState.phase === 'war') { ind.textContent = '⚔️ جنگ'; timer.classList.add('hidden'); }
  else if (globalState.phase === 'timed_war' && globalState.warEndTime) {
    ind.textContent = '⚔️ جنگ زمان‌دار'; timer.classList.remove('hidden'); updateTimer();
  } else { ind.textContent = '🕊️ صلح'; timer.classList.add('hidden'); }
  document.getElementById('global-msg').textContent = globalState.message || '';
  const btn = document.getElementById('btn-attack');
  const status = document.getElementById('war-status');
  if (btn) { btn.disabled = !globalState.warAllowed; btn.style.opacity = globalState.warAllowed ? '1' : '0.5'; }
  if (status) status.textContent = globalState.warAllowed ? t('war_allowed') : t('war_forbidden');
}
function updateTimer() {
  if (!globalState.warEndTime) return;
  const left = Math.max(0, globalState.warEndTime - Date.now());
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  const el = document.getElementById('war-timer');
  if (el) el.textContent = `${m}:${s.toString().padStart(2,'0')}`;
}
setInterval(updateTimer, 1000);

function renderHomeMap() {
  if (!publicState) return;
  const grid = document.getElementById('home-map');
  if (!grid) return;
  document.getElementById('online-count').textContent = `${publicState.playerCount || 0} ${t('online')}`;
  grid.innerHTML = publicState.countries.map(c => {
    let cls = 'country-card';
    let status = t('free');
    if (c.conquered || c.numStates === 0) {
      cls += ' taken';
      status = t('conquered') + (c.conqueredBy ? ` (${c.conqueredBy})` : '');
    } else if (c.taken) {
      cls += ' taken';
      status = c.ownerName || t('taken');
    }
    return `<div class="${cls}" onclick="pickCountry(${c.id})">
      <div class="cname">${c.name}</div>
      <div class="owner">${status}</div>
    </div>`;
  }).join('');
}

function doLogin() {
  const name = document.getElementById('player-name').value.trim();
  const password = document.getElementById('player-password').value;
  if (!name || !password) {
    document.getElementById('home-error').textContent = 'نام و رمز را وارد کن';
    return;
  }
  myName = name;
  send('login', { name, password });
}

function pickCountry(id) {
  const name = document.getElementById('player-name').value.trim();
  const password = document.getElementById('player-password').value;
  if (!name) { document.getElementById('home-error').textContent = 'اول اسمت رو بنویس'; return; }
  if (!password || password.length < 3) { document.getElementById('home-error').textContent = 'رمز حداقل ۳ کاراکتر'; return; }
  const c = publicState.countries[id];
  if (c.taken || c.conquered || c.numStates === 0) return;
  myName = name;
  selectedCountryId = id;
  document.getElementById('modal-country-name').textContent = c.originalName;
  document.getElementById('custom-country-name').value = '';
  document.getElementById('register-password').value = password;
  document.getElementById('modal').classList.remove('hidden');
}
function confirmJoin() {
  send('join', {
    name: myName,
    password: document.getElementById('register-password').value || document.getElementById('player-password').value,
    countryId: selectedCountryId,
    customName: document.getElementById('custom-country-name').value.trim() || null
  });
  closeModal();
}
function closeModal() { document.getElementById('modal').classList.add('hidden'); }

function showGame() {
  document.getElementById('screen-home').classList.add('hidden');
  document.getElementById('screen-game').classList.remove('hidden');
  document.getElementById('screen-admin').classList.add('hidden');
  renderGame();
  updateGlobalBar();
}

function renderGame() {
  if (!publicState || !privateState) return;
  const myC = publicState.countries[myCountryId];
  if (myC) document.getElementById('my-country-name').textContent = myC.name;
  const res = privateState.resources || { money: privateState.money, oil:0, metal:0, food:0 };
  document.getElementById('my-money').textContent = res.money || 0;
  const oilEl = document.getElementById('my-oil'); if (oilEl) oilEl.textContent = res.oil || 0;
  const metalEl = document.getElementById('my-metal'); if (metalEl) metalEl.textContent = res.metal || 0;
  const foodEl = document.getElementById('my-food'); if (foodEl) foodEl.textContent = res.food || 0;
  document.getElementById('my-military').textContent = privateState.military;
  document.getElementById('my-defense').textContent = privateState.defense || 0;
  const inc = privateState.incomeBreakdown || { money: privateState.income||0, oil:0, metal:0, food:0 };
  const big = document.getElementById('big-daily-income');
  if (big) big.textContent = `💰 ${inc.money||0}`;
  const br = document.getElementById('income-breakdown');
  if (br) br.textContent = `🛢 نفت +${inc.oil||0} | ⚙️ فلز +${inc.metal||0} | 🌾 غذا +${inc.food||0}`;
  const hours = Math.ceil((privateState.nextIncomeIn || 0) / 3600000);
  document.getElementById('income-timer').textContent = `${t('next_income')} ${hours} ${t('hours')}`;

  const nukeBadge = document.getElementById('nuke-badge');
  const btnNuke = document.getElementById('btn-nuke');
  if (privateState.hasNuke) { nukeBadge.classList.remove('hidden'); btnNuke.classList.remove('hidden'); }
  else { nukeBadge.classList.add('hidden'); btnNuke.classList.add('hidden'); }

  const B = getBuildings(), U = getUnits();
  const statesArr = privateState.states || [];
  document.getElementById('my-states').innerHTML = statesArr.map((st, idx) => {
    const blds = Object.entries(st.buildings || {}).map(([k,v]) => `${B[k]?.name||k}×${v}`).join('، ') || '—';
    const trps = Object.entries(st.troops || {}).map(([k,v]) => `${U[k]?.name||k}×${v}`).join('، ') || '—';
    return `<div class="state-item"><div><span class="name">${st.name}</span>
      <div class="info">ساختمان: ${blds}</div><div class="info">نیرو: ${trps}</div></div>
      <div class="info">#${idx+1}</div></div>`;
  }).join('');

  document.getElementById('all-countries').innerHTML = publicState.countries
    .filter(c => c.numStates > 0 || c.conquered)
    .sort((a,b) => b.numStates - a.numStates)
    .map(c => {
      let cls = 'mini-country';
      if (c.id === myCountryId) cls += ' mine';
      else if (c.conquered) cls += ' enemy';
      else if (c.taken) cls += ' enemy';
      let extra = isAdmin && c.military !== undefined ? ` | ⚔${c.military} | 💰${c.money}` : '';
      const mark = c.conquered ? ' 🏳' : '';
      const isAlly = (privateState.allyIds || []).includes(c.id);
      const allyMark = isAlly ? ' 🤝' : '';
      if (isAlly) cls += ' mine';
      return `<div class="${cls}"><span>${c.name}${mark}${allyMark} ${c.ownerName?'('+c.ownerName+')':''}</span><span>${c.numStates}${extra}</span></div>`;
    }).join('');

  document.getElementById('game-log').innerHTML = (publicState.log||[]).slice().reverse().map(l => `<div>${l}</div>`).join('');
  const stEl = document.getElementById('statements-list');
  if (stEl) {
    stEl.innerHTML = (publicState.statements||[]).slice().reverse().map(s =>
      `<div class="statement ${s.fromType==='un'?'un':''}"><strong>${s.from}</strong>: ${s.text}</div>`
    ).join('') || '<div class="hint">—</div>';
  }
  document.getElementById('online-count').textContent = `${publicState.playerCount||0} ${t('online')}`;
}

function openActionPanel(html) {
  const area = document.getElementById('action-area');
  if (!area) return;
  area.innerHTML = html;
  area.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function showBuild() {
  if (!privateState || !privateState.states || !privateState.states.length) {
    alert('ایالت‌های کشور لود نشده. صفحه را رفرش کن (یک‌بار کامل ببند و باز کن). اگر درست نشد به ادمین بگو سرور را ریست کند.');
    return;
  }
  const B = getBuildings();
  const opts = privateState.states.map((s,i) => `<option value="${i}">${s.name}</option>`).join('');
  const cards = Object.entries(B).map(([k,v]) => {
    const def = v.def ? `<span class="tag tag-def">🛡 ${v.def}</span>` : '';
    const prod = fmtProd(v.produce).replace(' | ', '');
    return `<label class="build-card">
      <input type="radio" name="build-type" value="${k}" />
      <div class="build-card-body">
        <div class="build-card-title">${v.name}</div>
        <div class="build-card-cost">هزینه: ${fmtCost(v.cost)}</div>
        <div class="build-card-prod">${prod || 'بدون درآمد'}${def}</div>
      </div>
    </label>`;
  }).join('');
  openActionPanel(`<div class="action-form">
    <label>ایالت</label>
    <select id="build-state">${opts}</select>
    <label style="margin-top:10px">انتخاب ساختمان</label>
    <div class="build-grid" id="build-type-grid">${cards}</div>
    <button class="btn btn-primary" onclick="doBuild()">ساخت</button>
    <button class="btn" onclick="document.getElementById('action-area').innerHTML=''">بستن</button></div>`);
}
function doBuild() {
  const selected = document.querySelector('input[name="build-type"]:checked');
  if (!selected) { alert('یک ساختمان انتخاب کن'); return; }
  send('action', { action:'build', stateIndex:+document.getElementById('build-state').value, buildingType:selected.value });
  document.getElementById('action-area').innerHTML = '';
}

function showTrain() {
  if (!privateState || !privateState.states || !privateState.states.length) {
    alert('ایالت‌های کشور لود نشده. صفحه را رفرش کن (یک‌بار کامل ببند و باز کن). اگر درست نشد به ادمین بگو سرور را ریست کند.');
    return;
  }
  const U = getUnits();
  const opts = privateState.states.map((s,i) => `<option value="${i}">${s.name}</option>`).join('');
  const cards = Object.entries(U).map(([k,v]) => {
    return `<label class="build-card">
      <input type="radio" name="train-type" value="${k}" />
      <div class="build-card-body">
        <div class="build-card-title">${v.name}</div>
        <div class="build-card-cost">هزینه هر واحد: ${fmtCost(v.cost)}</div>
      </div>
    </label>`;
  }).join('');
  openActionPanel(`<div class="action-form">
    <label>ایالت</label>
    <select id="train-state">${opts}</select>
    <label style="margin-top:10px">انتخاب نیرو</label>
    <div class="build-grid">${cards}</div>
    <label>تعداد</label>
    <input type="number" id="train-count" value="1" min="1" max="30"/>
    <button class="btn btn-primary" onclick="doTrain()">آموزش</button>
    <button class="btn" onclick="document.getElementById('action-area').innerHTML=''">بستن</button></div>`);
}
function doTrain() {
  const selected = document.querySelector('input[name="train-type"]:checked');
  if (!selected) { alert('یک نیرو انتخاب کن'); return; }
  send('action', { action:'train', stateIndex:+document.getElementById('train-state').value, unitType:selected.value, count:+document.getElementById('train-count').value||1 });
  document.getElementById('action-area').innerHTML = '';
}

function showAttack() {
  if (!globalState.warAllowed) return alert(t('war_forbidden'));
  if (!privateState || !publicState) { alert('داده بازی لود نشده'); return; }
  const U = getUnits();
  const neighbors = privateState.neighbors || [];
  const targets = publicState.countries.filter(c => c.numStates > 0 && c.id !== myCountryId && c.taken);
  if (!targets.length) return alert('هدفی نیست');
  const topts = targets.map(c => `<option value="${c.id}">${c.name} (${c.numStates})${neighbors.includes(c.id)?' 🔗':''}</option>`).join('');
  const uopts = Object.entries(U).map(([k,v]) => `<option value="${k}">${v.name}</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>هدف</label><select id="attack-target">${topts}</select>
    <label>نیرو</label><select id="attack-unit">${uopts}</select>
    <label>تعداد</label><input type="number" id="attack-count" value="1" min="1" max="30"/>
    <label>نوع حمله</label>
    <select id="attack-target-type">
      <option value="military">نیروهای نظامی</option>
      <option value="economy">زیرساخت اقتصادی</option>
      <option value="conquer">فتح کامل (اگر خیلی قوی‌تر باشی)</option>
    </select>
    <p class="hint">تانک، توپخانه و سرباز فقط به همسایه</p>
    <button class="btn btn-danger" onclick="doAttack()">حمله!</button></div>`;
}
function doAttack() {
  send('action', {
    action:'attack',
    targetId:+document.getElementById('attack-target').value,
    unitType:document.getElementById('attack-unit').value,
    count:+document.getElementById('attack-count').value||1,
    targetType:document.getElementById('attack-target-type').value
  });
  document.getElementById('action-area').innerHTML = '';
}

function showNuke() {
  if (!privateState?.hasNuke) return;
  if (!globalState.warAllowed) return alert(t('war_forbidden'));
  const targets = publicState.countries.filter(c => c.numStates > 0 && c.id !== myCountryId);
  const topts = targets.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>هدف</label><select id="nuke-target">${topts}</select>
    <button class="btn btn-nuke" onclick="doNuke()">پرتاب بمب اتم</button></div>`;
}
function doNuke() {
  send('action', { action:'attack', targetId:+document.getElementById('nuke-target').value, unitType:'nuke', count:1 });
  document.getElementById('action-area').innerHTML = '';
}

function showTransfer() {
  const targets = publicState.countries.filter(c => c.taken && c.id !== myCountryId);
  if (!targets.length) return alert('—');
  const topts = targets.map(c => `<option value="${c.id}">${c.name} (${c.ownerName})</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>هدف</label><select id="transfer-target">${topts}</select>
    <label>نوع منبع</label>
    <select id="transfer-res">
      <option value="money">پول 💰</option>
      <option value="oil">نفت 🛢</option>
      <option value="metal">فلز ⚙️</option>
      <option value="food">غذا 🌾</option>
    </select>
    <label>مقدار</label><input type="number" id="transfer-amount" value="100" min="1"/>
    <button class="btn btn-primary" onclick="doTransfer()">ارسال</button></div>`;
}
function doTransfer() {
  send('action', {
    action:'transfer',
    targetId:+document.getElementById('transfer-target').value,
    amount:+document.getElementById('transfer-amount').value,
    resType: document.getElementById('transfer-res').value
  });
  document.getElementById('action-area').innerHTML = '';
}

function showStatement() {
  if (!privateState) {
    alert('هنوز وارد کشور نشدی.');
    return;
  }
  const left = privateState.statementsLeft ?? 0;
  openActionPanel(`<div class="action-form">
    <label>بیانیه (باقی‌مانده امروز: ${left})</label>
    <textarea id="statement-text" rows="3" maxlength="300" style="width:100%;padding:8px;border-radius:8px;border:1px solid #e2e8f0"></textarea>
    <button class="btn btn-primary" onclick="doStatement()" ${left<=0?'disabled':''}>ارسال</button>
    <button class="btn" onclick="document.getElementById('action-area').innerHTML=''">بستن</button></div>`);
}
function doStatement() {
  const text = document.getElementById('statement-text').value.trim();
  if (!text) return;
  send('action', { action:'statement', text });
  document.getElementById('action-area').innerHTML = '';
}



function resLabel(k) {
  return ({ money:'💰 پول', oil:'🛢 نفت', metal:'⚙️ فلز', food:'🌾 غذا' })[k] || k;
}
function fmtOfferRes(obj) {
  if (!obj) return '—';
  return Object.entries(obj).filter(([,v]) => v > 0).map(([k,v]) => `${v} ${resLabel(k)}`).join(' + ') || '—';
}
function showTrade() {
  if (!privateState || !publicState) return;
  const myId = myCountryId;
  const incoming = (publicState.tradeOffers || []).filter(t => t.toId === myId);
  const outgoing = (publicState.tradeOffers || []).filter(t => t.fromId === myId);
  const targets = publicState.countries.filter(c => c.taken && c.id !== myId && c.numStates > 0);

  let html = '<div class="action-form">';
  html += '<h4 style="margin:6px 0">پیشنهادهای دریافتی</h4>';
  if (!incoming.length) html += '<div class="hint">پیشنهادی نیست</div>';
  for (const t of incoming) {
    const from = publicState.countries[t.fromId];
    html += `<div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;margin:6px 0">
      <div><strong>${from ? from.name : t.fromId}</strong></div>
      <div class="hint">می‌دهد: ${fmtOfferRes(t.give)}</div>
      <div class="hint">می‌خواهد: ${fmtOfferRes(t.want)}</div>
      <div class="btn-row" style="margin-top:6px">
        <button class="btn btn-success" onclick="acceptTrade('${t.id}')">قبول</button>
        <button class="btn btn-danger" onclick="rejectTrade('${t.id}')">رد</button>
      </div>
    </div>`;
  }

  html += '<h4 style="margin:12px 0 6px">پیشنهادهای ارسالی</h4>';
  if (!outgoing.length) html += '<div class="hint">—</div>';
  for (const t of outgoing) {
    const to = publicState.countries[t.toId];
    html += `<div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;margin:6px 0">
      <div>به: <strong>${to ? to.name : t.toId}</strong></div>
      <div class="hint">می‌دهی: ${fmtOfferRes(t.give)} | می‌خواهی: ${fmtOfferRes(t.want)}</div>
      <button class="btn" style="margin-top:4px" onclick="cancelTrade('${t.id}')">لغو</button>
    </div>`;
  }

  html += '<h4 style="margin:12px 0 6px">پیشنهاد معامله جدید</h4>';
  if (!targets.length) html += '<div class="hint">کشوری برای معامله نیست</div>';
  else {
    const opts = targets.map(c => `<option value="${c.id}">${c.name} (${c.ownerName||''})</option>`).join('');
    html += `<label>طرف معامله</label><select id="trade-target">${opts}</select>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
        <div>
          <strong>تو می‌دهی</strong>
          <label>پول</label><input type="number" id="give-money" value="0" min="0"/>
          <label>نفت</label><input type="number" id="give-oil" value="0" min="0"/>
          <label>فلز</label><input type="number" id="give-metal" value="0" min="0"/>
          <label>غذا</label><input type="number" id="give-food" value="0" min="0"/>
        </div>
        <div>
          <strong>تو می‌گیری</strong>
          <label>پول</label><input type="number" id="want-money" value="0" min="0"/>
          <label>نفت</label><input type="number" id="want-oil" value="0" min="0"/>
          <label>فلز</label><input type="number" id="want-metal" value="0" min="0"/>
          <label>غذا</label><input type="number" id="want-food" value="0" min="0"/>
        </div>
      </div>
      <button class="btn btn-primary" style="margin-top:10px" onclick="proposeTrade()">ارسال پیشنهاد</button>`;
  }
  html += '</div>';
  document.getElementById('action-area').innerHTML = html;
}
function proposeTrade() {
  const give = {
    money: +document.getElementById('give-money').value || 0,
    oil: +document.getElementById('give-oil').value || 0,
    metal: +document.getElementById('give-metal').value || 0,
    food: +document.getElementById('give-food').value || 0
  };
  const want = {
    money: +document.getElementById('want-money').value || 0,
    oil: +document.getElementById('want-oil').value || 0,
    metal: +document.getElementById('want-metal').value || 0,
    food: +document.getElementById('want-food').value || 0
  };
  send('action', {
    action: 'propose_trade',
    targetId: +document.getElementById('trade-target').value,
    give, want
  });
  document.getElementById('action-area').innerHTML = '';
}
function acceptTrade(offerId) {
  send('action', { action: 'accept_trade', offerId });
  document.getElementById('action-area').innerHTML = '';
}
function rejectTrade(offerId) {
  send('action', { action: 'reject_trade', offerId });
  document.getElementById('action-area').innerHTML = '';
}
function cancelTrade(offerId) {
  send('action', { action: 'cancel_trade', offerId });
  document.getElementById('action-area').innerHTML = '';
}

function showDiplomacy() {
  if (!privateState || !publicState) return;
  const myId = myCountryId;
  const allies = (privateState.allyIds || []).map(id => publicState.countries[id]).filter(Boolean);
  const incoming = (publicState.allianceRequests || []).filter(r => r.toId === myId);
  const outgoing = (publicState.allianceRequests || []).filter(r => r.fromId === myId);
  const candidates = publicState.countries.filter(c =>
    c.taken && c.id !== myId && !(privateState.allyIds || []).includes(c.id) && c.numStates > 0
  );

  let html = '<div class="action-form">';
  html += '<h4 style="margin:8px 0">متحدان</h4>';
  if (!allies.length) html += '<div class="hint">متحدی نداری</div>';
  else {
    for (const a of allies) {
      html += `<div style="display:flex;justify-content:space-between;gap:8px;margin:4px 0">
        <span>🤝 ${a.name}</span>
        <button class="btn btn-danger" style="padding:4px 10px" onclick="leaveAlliance(${a.id})">ترک اتحاد</button>
      </div>`;
    }
  }

  html += '<h4 style="margin:12px 0 6px">درخواست‌های دریافتی</h4>';
  if (!incoming.length) html += '<div class="hint">—</div>';
  else {
    for (const r of incoming) {
      const from = publicState.countries[r.fromId];
      html += `<div style="display:flex;justify-content:space-between;gap:8px;margin:4px 0;flex-wrap:wrap">
        <span>${from ? from.name : r.fromId}</span>
        <span>
          <button class="btn btn-success" style="padding:4px 10px" onclick="acceptAlliance(${r.fromId})">قبول</button>
          <button class="btn" style="padding:4px 10px" onclick="rejectAlliance(${r.fromId})">رد</button>
        </span>
      </div>`;
    }
  }

  html += '<h4 style="margin:12px 0 6px">پیشنهاد اتحاد</h4>';
  if (outgoing.length) {
    html += '<div class="hint">در انتظار پاسخ: ' + outgoing.map(r => {
      const to = publicState.countries[r.toId];
      return to ? to.name : r.toId;
    }).join('، ') + '</div>';
  }
  if (!candidates.length) html += '<div class="hint">کشوری برای پیشنهاد نیست</div>';
  else {
    const opts = candidates.map(c => `<option value="${c.id}">${c.name} (${c.ownerName||''})</option>`).join('');
    html += `<select id="ally-target">${opts}</select>
      <button class="btn btn-primary" style="margin-top:8px" onclick="proposeAlliance()">پیشنهاد اتحاد</button>`;
  }
  html += '</div>';
  document.getElementById('action-area').innerHTML = html;
}
function proposeAlliance() {
  const targetId = +document.getElementById('ally-target').value;
  send('action', { action: 'propose_alliance', targetId });
  document.getElementById('action-area').innerHTML = '';
}
function acceptAlliance(fromId) {
  send('action', { action: 'accept_alliance', fromId });
  document.getElementById('action-area').innerHTML = '';
}
function rejectAlliance(fromId) {
  send('action', { action: 'reject_alliance', fromId });
  document.getElementById('action-area').innerHTML = '';
}
function leaveAlliance(targetId) {
  if (!confirm('اتحاد را ترک می‌کنی؟')) return;
  send('action', { action: 'leave_alliance', targetId });
  document.getElementById('action-area').innerHTML = '';
}

function showChangePass() {
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>رمز جدید</label><input type="password" id="new-pass" maxlength="30"/>
    <button class="btn btn-primary" onclick="doChangePass()">عوض کردن رمز</button></div>`;
}
function doChangePass() {
  const password = document.getElementById('new-pass').value;
  if (password.length < 3) return alert('حداقل ۳ کاراکتر');
  send('action', { action:'change_password', password });
  document.getElementById('action-area').innerHTML = '';
}

// Admin
function showAdminLogin() {
  document.getElementById('admin-modal').classList.remove('hidden');
  document.getElementById('admin-password').value = '';
  document.getElementById('admin-login-error').textContent = '';
}
function closeAdminModal() { document.getElementById('admin-modal').classList.add('hidden'); }
function doAdminLogin() { send('admin_login', { password: document.getElementById('admin-password').value }); }

function showAdminPanel() {
  document.getElementById('screen-home').classList.add('hidden');
  document.getElementById('screen-game').classList.add('hidden');
  document.getElementById('screen-admin').classList.remove('hidden');
  updateAdminStatus();
  populateAdminCountrySelect();
  renderAdminStatements();
  renderAdminPlayers();
  adminLoadLogs('all');
  adminLoadErrors();
}
function updateAdminStatus() {
  const el = document.getElementById('admin-status');
  if (!el) return;
  let phase = 'صلح';
  if (globalState.phase === 'war') phase = 'جنگ';
  if (globalState.phase === 'timed_war') phase = 'جنگ زمان‌دار';
  el.textContent = phase;
}
function populateAdminCountrySelect() {
  const sel = document.getElementById('admin-country');
  if (!sel || !publicState) return;
  sel.innerHTML = publicState.countries.map(c =>
    `<option value="${c.id}">${c.name} ${c.ownerName?'('+c.ownerName+')':''} ${c.conquered?'[فتح]':''}</option>`
  ).join('');
}
function renderAdminStatements() {
  const el = document.getElementById('admin-statements');
  if (!el || !publicState) return;
  el.innerHTML = (publicState.statements || []).slice().reverse().map(s =>
    `<div class="statement ${s.fromType==='un'?'un':''}"><strong>${s.from}</strong>: ${s.text}</div>`
  ).join('') || '—';
}



function renderAdminPlayers() {
  const el = document.getElementById('admin-players');
  const sel = document.getElementById('admin-player-country');
  if (!el || !publicState) return;
  const list = publicState.countries.filter(c => c.taken || c.banned);
  el.innerHTML = list.length ? list.map(c => {
    const st = [];
    if (c.online) st.push('🟢 آنلاین'); else st.push('⚫ آفلاین');
    if (c.banned) st.push('🚫 بن');
    if (c.frozen) st.push('🔒 قفل');
    if (c.conquered) st.push('🏳 فتح');
    const res = c.resources ? `💰${c.resources.money||0}` : (c.money != null ? `💰${c.money}` : '');
    const mil = c.military != null ? `⚔${c.military}` : '';
    return `<div style="border-bottom:1px solid #eee;padding:6px 0;cursor:pointer" onclick="document.getElementById('admin-player-country').value='${c.id}'">
      <strong>${c.name}</strong> (${c.ownerName||'—'}) — ${st.join(' | ')}
      <div class="hint">${res} ${mil} | ایالت: ${c.numStates}</div>
    </div>`;
  }).join('') : '<div class="hint">بازیکنی نیست</div>';
  if (sel) {
    sel.innerHTML = publicState.countries.map(c =>
      `<option value="${c.id}">${c.name} ${c.ownerName?'('+c.ownerName+')':''}</option>`
    ).join('');
  }
}
function adminLoadErrors() { send('admin_action', { action: 'get_system_errors' }); }
function adminClearErrors() {
  if (!confirm('خطاهای سیستمی پاک شوند؟')) return;
  send('admin_action', { action: 'clear_system_errors' });
}
function adminLoadLogs(kind) { send('admin_action', { action: 'get_logs', kind: kind || 'all' }); }
function adminClearLogs() {
  if (!confirm('همه لاگ‌ها پاک شود؟')) return;
  send('admin_action', { action: 'clear_logs' });
}
function adminKick() { send('admin_action', { action:'kick_player', countryId:+document.getElementById('admin-player-country').value }); }
function adminBan() { if(confirm('بن شود؟')) send('admin_action', { action:'ban_player', countryId:+document.getElementById('admin-player-country').value }); }
function adminUnban() { send('admin_action', { action:'unban_player', countryId:+document.getElementById('admin-player-country').value }); }
function adminFreeze() { send('admin_action', { action:'freeze_player', countryId:+document.getElementById('admin-player-country').value }); }
function adminUnfreeze() { send('admin_action', { action:'unfreeze_player', countryId:+document.getElementById('admin-player-country').value }); }
function adminResetPass() {
  const password = document.getElementById('admin-reset-pass').value || '1234';
  send('admin_action', { action:'reset_player_password', countryId:+document.getElementById('admin-player-country').value, password });
}
function adminReleaseCountry() {
  if (!confirm('کشور کاملاً آزاد شود و پیشرفت پاک شود؟')) return;
  send('admin_action', { action:'release_country', countryId:+document.getElementById('admin-player-country').value });
}

function adminSetStatementLimit() {
  const limit = +document.getElementById('admin-statement-limit').value || 8;
  send('admin_action', { action: 'set_statement_limit', limit });
}
function adminChangePassword() {
  const password = (document.getElementById('admin-new-password').value || '').trim();
  if (password.length < 4) return alert('حداقل ۴ کاراکتر');
  if (!confirm('رمز ادمین عوض شود؟')) return;
  send('admin_action', { action: 'change_admin_password', password });
  document.getElementById('admin-new-password').value = '';
}
function adminResetWorld() {
  if (!confirm('همه چیز پاک می‌شود. مطمئنی؟')) return;
  send('admin_action', { action: 'reset_world' });
}
function adminSetPhase(phase) { send('admin_action', { action:'set_phase', phase }); }
function adminStartTimedWar() { send('admin_action', { action:'start_timed_war', minutes:+document.getElementById('war-minutes').value||30 }); }
function adminRenameCountry() {
  send('admin_action', { action:'rename_country', countryId:+document.getElementById('admin-country').value, name:document.getElementById('admin-rename-country').value });
}
function adminRenameOwner() {
  send('admin_action', { action:'rename_owner', countryId:+document.getElementById('admin-country').value, name:document.getElementById('admin-rename-owner').value });
}
function adminGiveMoney() { send('admin_action', { action:'give_money', countryId:+document.getElementById('admin-country').value, amount:+document.getElementById('admin-give-money').value }); }
function adminTakeMoney() { send('admin_action', { action:'take_money', countryId:+document.getElementById('admin-country').value, amount:+document.getElementById('admin-take-money').value }); }
function adminGiveUnit() { send('admin_action', { action:'give_unit', countryId:+document.getElementById('admin-country').value, unitType:document.getElementById('admin-unit').value, count:+document.getElementById('admin-unit-count').value||1 }); }
function adminTakeUnit() { send('admin_action', { action:'take_unit', countryId:+document.getElementById('admin-country').value, unitType:document.getElementById('admin-take-unit').value, count:+document.getElementById('admin-take-unit-count').value||1 }); }
function adminGiveBuilding() { send('admin_action', { action:'give_building', countryId:+document.getElementById('admin-country').value, buildingType:document.getElementById('admin-building').value, count:+document.getElementById('admin-building-count').value||1 }); }
function adminTakeBuilding() { send('admin_action', { action:'take_building', countryId:+document.getElementById('admin-country').value, buildingType:document.getElementById('admin-take-building').value, count:+document.getElementById('admin-take-building-count').value||1 }); }
function adminGiveNuke() { send('admin_action', { action:'give_nuke', countryId:+document.getElementById('admin-country').value }); }
function adminRemoveNuke() { send('admin_action', { action:'remove_nuke', countryId:+document.getElementById('admin-country').value }); }
function adminSendMessage() {
  const text = document.getElementById('admin-message').value.trim();
  if (text) send('admin_action', { action:'set_message', text });
  document.getElementById('admin-message').value = '';
}
function adminClearMessage() { send('admin_action', { action:'clear_message' }); }
function adminUNStatement() {
  const text = document.getElementById('un-statement-text').value.trim();
  if (text) send('admin_action', { action:'un_statement', text });
  document.getElementById('un-statement-text').value = '';
}
function backToHome() {
  document.getElementById('screen-admin').classList.add('hidden');
  if (myCountryId != null) document.getElementById('screen-game').classList.remove('hidden');
  else document.getElementById('screen-home').classList.remove('hidden');
}

const savedName = localStorage.getItem('cw_name');
if (savedName) {
  const el = document.getElementById('player-name');
  if (el) el.value = savedName;
}
connect();
document.getElementById('lang-toggle').textContent = currentLang === 'fa' ? 'EN' : 'FA';
document.documentElement.dir = currentLang === 'fa' ? 'rtl' : 'ltr';
