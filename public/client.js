let ws = null;
let myCountryId = null;
let myName = null;
let isAdmin = false;
let publicState = null;
let privateState = null;
let selectedCountryId = null;
let globalState = { phase: "peace", warAllowed: false, dailyLimit: 8 };
let currentLang = localStorage.getItem('cw_lang') || 'fa';

const i18n = {
  fa: {
    subtitle: "یک سرور • حداکثر ۵۰ بازیکن",
    your_name: "نام شما",
    password: "رمز عبور",
    login_btn: "ورود به کشور خودم",
    pick_hint: "یا یک کشور خالی انتخاب کن (ثبت‌نام):",
    my_states: "ایالت‌های من",
    actions: "اقدامات",
    build: "ساخت",
    train: "آموزش نیرو",
    attack: "حمله",
    nuke: "بمب اتم",
    transfer: "انتقال پول",
    statement: "بیانیه",
    change_pass: "عوض کردن رمز",
    countries: "کشورها",
    events: "رویدادها",
    statements_title: "بیانیه‌ها",
    admin_panel: "⚙ پنل ادمین",
    current_status: "وضعیت",
    war_control: "فاز جنگ",
    start_war: "شروع جنگ",
    declare_peace: "اعلام صلح",
    timed_war: "جنگ زمان‌دار (دقیقه)",
    start_timed: "شروع",
    give_items: "دادن / گرفتن وسیله",
    un_statement: "بیانیه سازمان ملل",
    public_msg: "پیام عمومی",
    back_home: "بازگشت",
    name_country: "نام کشور + رمز",
    confirm: "تأیید",
    cancel: "لغو",
    phase_peace: "🕊️ صلح",
    phase_war: "⚔️ جنگ",
    phase_timed: "⚔️ جنگ زمان‌دار",
    war_allowed: "حمله مجاز است",
    war_forbidden: "فاز صلح — حمله ممنوع",
    free: "آزاد",
    taken: "اشغال",
    online: "آنلاین",
    building: "ساختمان",
    troops: "نیرو",
    state: "ایالت",
    unit_type: "نوع نیرو",
    count: "تعداد",
    target: "هدف",
    amount: "مبلغ",
    target_type: "نوع حمله",
    tgt_military: "نیروهای نظامی",
    tgt_economy: "زیرساخت اقتصادی",
    tgt_conquer: "فتح کامل (اگر خیلی قوی‌تر باشی)",
    tank_hint: "تانک و توپخانه فقط به همسایه",
    do_build: "ساخت",
    do_train: "آموزش",
    do_attack: "حمله!",
    do_nuke: "پرتاب بمب اتم",
    do_transfer: "ارسال پول",
    do_statement: "ارسال بیانیه",
    left_today: "باقی‌مانده امروز",
    next_income: "درآمد بعدی حدوداً",
    hours: "ساعت دیگر",
    mine: "معدن", refinery: "پالایشگاه", factory: "کارخانه", power: "نیروگاه",
    bank: "بانک", trade: "مرکز تجارت", defense: "پدافند",
    tank: "تانک", fighter: "جنگنده", missile: "موشک", artillery: "توپخانه",
  },
  en: {
    subtitle: "One server • Max 50 players",
    your_name: "Your Name",
    password: "Password",
    login_btn: "Login to my country",
    pick_hint: "Or pick an empty country (register):",
    my_states: "My States",
    actions: "Actions",
    build: "Build",
    train: "Train",
    attack: "Attack",
    nuke: "Nuke",
    transfer: "Transfer",
    statement: "Statement",
    change_pass: "Change Password",
    countries: "Countries",
    events: "Events",
    statements_title: "Statements",
    admin_panel: "⚙ Admin",
    current_status: "Status",
    war_control: "War Phase",
    start_war: "Start War",
    declare_peace: "Peace",
    timed_war: "Timed War (min)",
    start_timed: "Start",
    give_items: "Give / Take items",
    un_statement: "UN Statement",
    public_msg: "Public Message",
    back_home: "Back",
    name_country: "Country name + password",
    confirm: "Confirm",
    cancel: "Cancel",
    phase_peace: "🕊️ Peace",
    phase_war: "⚔️ War",
    phase_timed: "⚔️ Timed War",
    war_allowed: "Attacks allowed",
    war_forbidden: "Peace — no attacks",
    free: "Free",
    taken: "Taken",
    online: "online",
    building: "Buildings",
    troops: "Troops",
    state: "State",
    unit_type: "Unit",
    count: "Count",
    target: "Target",
    amount: "Amount",
    target_type: "Attack type",
    tgt_military: "Military units",
    tgt_economy: "Economy / buildings",
    tgt_conquer: "Full conquest (if much stronger)",
    tank_hint: "Tank & Artillery: neighbors only",
    do_build: "Build",
    do_train: "Train",
    do_attack: "Attack!",
    do_nuke: "Launch Nuke",
    do_transfer: "Send Money",
    do_statement: "Post Statement",
    left_today: "Left today",
    next_income: "Next income in ~",
    hours: "hours",
    mine: "Mine", refinery: "Refinery", factory: "Factory", power: "Power",
    bank: "Bank", trade: "Trade Center", defense: "Defense",
    tank: "Tank", fighter: "Fighter", missile: "Missile", artillery: "Artillery",
  }
};

function t(key) { return (i18n[currentLang] && i18n[currentLang][key]) || key; }

function applyLang() {
  document.documentElement.lang = currentLang;
  document.documentElement.dir = currentLang === 'fa' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (i18n[currentLang][key]) el.textContent = i18n[currentLang][key];
  });
  document.getElementById('lang-toggle').textContent = currentLang === 'fa' ? 'EN' : 'FA';
  updateGlobalBar();
  if (publicState) {
    renderHomeMap();
    if (myCountryId != null) renderGame();
  }
}

function toggleLang() {
  currentLang = currentLang === 'fa' ? 'en' : 'fa';
  localStorage.setItem('cw_lang', currentLang);
  applyLang();
}

function getBuildings() {
  return {
    mine: { name: t('mine'), cost: 800 },
    refinery: { name: t('refinery'), cost: 1500 },
    factory: { name: t('factory'), cost: 2200 },
    power: { name: t('power'), cost: 1100 },
    bank: { name: t('bank'), cost: 3000 },
    trade: { name: t('trade'), cost: 2800 },
    defense: { name: t('defense'), cost: 2000 }
  };
}
function getUnits() {
  return {
    tank: { name: t('tank'), cost: 600 },
    fighter: { name: t('fighter'), cost: 900 },
    missile: { name: t('missile'), cost: 1400 },
    artillery: { name: t('artillery'), cost: 1100 }
  };
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${protocol}://${location.host}`);
  ws.onopen = () => console.log('connected');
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
  if (type === 'global_update') {
    globalState = payload;
    updateGlobalBar();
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
    localStorage.setItem('cw_name', myName);
    showGame();
  }
  if (type === 'state_update') {
    publicState = payload.public;
    if (payload.private) privateState = payload.private;
    if (payload.public?.global) {
      globalState = payload.public.global;
      updateGlobalBar();
    }
    if (myCountryId != null) renderGame();
    else renderHomeMap();
    if (isAdmin) {
      populateAdminCountrySelect();
      renderAdminStatements();
    }
  }
}

function updateGlobalBar() {
  const ind = document.getElementById('phase-indicator');
  const timer = document.getElementById('war-timer');
  if (globalState.phase === 'war') { ind.textContent = t('phase_war'); timer.classList.add('hidden'); }
  else if (globalState.phase === 'timed_war' && globalState.warEndTime) {
    ind.textContent = t('phase_timed'); timer.classList.remove('hidden'); updateTimer();
  } else { ind.textContent = t('phase_peace'); timer.classList.add('hidden'); }
  document.getElementById('global-msg').textContent = globalState.message || '';
  const btn = document.getElementById('btn-attack');
  const status = document.getElementById('war-status');
  if (btn) { btn.disabled = !globalState.warAllowed; btn.style.opacity = globalState.warAllowed ? '1' : '0.5'; }
  if (status) status.textContent = globalState.warAllowed ? t('war_allowed') : t('war_forbidden');
}

function updateTimer() {
  if (!globalState.warEndTime) return;
  const left = Math.max(0, globalState.warEndTime - Date.now());
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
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
    let cls = 'country-card' + (c.taken ? ' taken' : '');
    return `<div class="${cls}" onclick="pickCountry(${c.id})">
      <div class="cname">${c.name}</div>
      <div class="owner">${c.taken ? (c.ownerName || t('taken')) : t('free')}</div>
    </div>`;
  }).join('');
}

function doLogin() {
  const name = document.getElementById('player-name').value.trim();
  const password = document.getElementById('player-password').value;
  if (!name || !password) {
    document.getElementById('home-error').textContent = currentLang === 'fa' ? 'نام و رمز را وارد کن' : 'Enter name and password';
    return;
  }
  myName = name;
  send('login', { name, password });
}

function pickCountry(id) {
  const name = document.getElementById('player-name').value.trim();
  const password = document.getElementById('player-password').value;
  if (!name) {
    document.getElementById('home-error').textContent = currentLang === 'fa' ? 'اول اسمت رو بنویس' : 'Enter your name first';
    return;
  }
  if (!password || password.length < 3) {
    document.getElementById('home-error').textContent = currentLang === 'fa' ? 'رمز حداقل ۳ کاراکتر' : 'Password min 3 chars';
    return;
  }
  const c = publicState.countries[id];
  if (c.taken) return;
  myName = name;
  selectedCountryId = id;
  document.getElementById('modal-country-name').textContent = c.originalName;
  document.getElementById('custom-country-name').value = '';
  document.getElementById('register-password').value = password;
  document.getElementById('modal').classList.remove('hidden');
}

function confirmJoin() {
  const customName = document.getElementById('custom-country-name').value.trim();
  const password = document.getElementById('register-password').value || document.getElementById('player-password').value;
  send('join', {
    name: myName,
    password,
    countryId: selectedCountryId,
    customName: customName || null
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
  document.getElementById('my-money').textContent = privateState.money;
  document.getElementById('my-income').textContent = privateState.income;
  const bigIncome = document.getElementById('big-daily-income');
  if (bigIncome) bigIncome.textContent = privateState.income;
  if (bigIncome) bigIncome.textContent = privateState.income;
  document.getElementById('my-military').textContent = privateState.military;
  document.getElementById('my-defense').textContent = privateState.defense || 0;

  const hours = Math.ceil((privateState.nextIncomeIn || 0) / 3600000);
  document.getElementById('income-timer').textContent = `${t('next_income')} ${hours} ${t('hours')}`;

  const nukeBadge = document.getElementById('nuke-badge');
  const btnNuke = document.getElementById('btn-nuke');
  if (privateState.hasNuke) { nukeBadge.classList.remove('hidden'); btnNuke.classList.remove('hidden'); }
  else { nukeBadge.classList.add('hidden'); btnNuke.classList.add('hidden'); }

  const B = getBuildings(), U = getUnits();
  document.getElementById('my-states').innerHTML = privateState.states.map((st, idx) => {
    const blds = Object.entries(st.buildings || {}).map(([k,v]) => `${B[k]?.name||k}×${v}`).join('، ') || '—';
    const trps = Object.entries(st.troops || {}).map(([k,v]) => `${U[k]?.name||k}×${v}`).join('، ') || '—';
    return `<div class="state-item"><div><span class="name">${st.name}</span>
      <div class="info">${t('building')}: ${blds}</div>
      <div class="info">${t('troops')}: ${trps}</div></div>
      <div class="info">#${idx+1}</div></div>`;
  }).join('');

  // Fog of war: only basic info
  document.getElementById('all-countries').innerHTML = publicState.countries
    .filter(c => c.numStates > 0)
    .sort((a,b) => b.numStates - a.numStates)
    .map(c => {
      let cls = 'mini-country';
      if (c.id === myCountryId) cls += ' mine';
      else if (c.taken) cls += ' enemy';
      let extra = '';
      if (isAdmin && c.military !== undefined) extra = ` | ⚔${c.military} | 💰${c.money}`;
      return `<div class="${cls}"><span>${c.name} ${c.ownerName?'('+c.ownerName+')':''}</span>
        <span>${c.numStates}${extra}</span></div>`;
    }).join('');

  document.getElementById('game-log').innerHTML = (publicState.log||[]).slice().reverse()
    .map(l => `<div>${l}</div>`).join('');

  const stEl = document.getElementById('statements-list');
  if (stEl) {
    stEl.innerHTML = (publicState.statements||[]).slice().reverse().map(s => {
      const cls = s.fromType === 'un' ? 'statement un' : 'statement';
      return `<div class="${cls}"><strong>${s.from}</strong>: ${s.text}</div>`;
    }).join('') || '<div class="hint">—</div>';
  }

  document.getElementById('online-count').textContent = `${publicState.playerCount||0} ${t('online')}`;
}

// Actions
function showBuild() {
  if (!privateState) return;
  const B = getBuildings();
  const incomeMap = { mine:120, refinery:250, factory:180, power:90, bank:350, trade:300, defense:0 };
  const opts = privateState.states.map((s,i) => `<option value="${i}">${s.name}</option>`).join('');
  const bopts = Object.entries(B).map(([k,v]) => {
    const inc = incomeMap[k] || 0;
    const incText = inc > 0 ? ` | +${inc}/روز` : '';
    return `<option value="${k}">${v.name} (${v.cost}💰${incText})</option>`;
  }).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('state')}</label><select id="build-state">${opts}</select>
    <label>${t('building')}</label><select id="build-type">${bopts}</select>
    <button class="btn btn-primary" onclick="doBuild()">${t('do_build')}</button></div>`;
}
function doBuild() {
  send('action', { action:'build', stateIndex:+document.getElementById('build-state').value, buildingType:document.getElementById('build-type').value });
  document.getElementById('action-area').innerHTML = '';
}

function showTrain() {
  if (!privateState) return;
  const U = getUnits();
  const opts = privateState.states.map((s,i) => `<option value="${i}">${s.name}</option>`).join('');
  const uopts = Object.entries(U).map(([k,v]) => `<option value="${k}">${v.name} (${v.cost})</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('state')}</label><select id="train-state">${opts}</select>
    <label>${t('unit_type')}</label><select id="train-type">${uopts}</select>
    <label>${t('count')}</label><input type="number" id="train-count" value="1" min="1" max="20"/>
    <button class="btn btn-primary" onclick="doTrain()">${t('do_train')}</button></div>`;
}
function doTrain() {
  send('action', { action:'train', stateIndex:+document.getElementById('train-state').value, unitType:document.getElementById('train-type').value, count:+document.getElementById('train-count').value||1 });
  document.getElementById('action-area').innerHTML = '';
}

function showAttack() {
  if (!globalState.warAllowed) return alert(t('war_forbidden'));
  if (!privateState || !publicState) return;
  const U = getUnits();
  const neighbors = privateState.neighbors || [];
  const targets = publicState.countries.filter(c => c.numStates > 0 && c.id !== myCountryId && c.taken);
  const topts = targets.map(c => `<option value="${c.id}">${c.name} (${c.numStates})${neighbors.includes(c.id)?' 🔗':''}</option>`).join('');
  const uopts = Object.entries(U).map(([k,v]) => `<option value="${k}">${v.name}</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('target')}</label><select id="attack-target">${topts}</select>
    <label>${t('unit_type')}</label><select id="attack-unit">${uopts}</select>
    <label>${t('count')}</label><input type="number" id="attack-count" value="1" min="1" max="30"/>
    <label>${t('target_type')}</label>
    <select id="attack-target-type">
      <option value="military">${t('tgt_military')}</option>
      <option value="economy">${t('tgt_economy')}</option>
      <option value="conquer">${t('tgt_conquer')}</option>
    </select>
    <p class="hint">${t('tank_hint')}</p>
    <button class="btn btn-danger" onclick="doAttack()">${t('do_attack')}</button></div>`;
}
function doAttack() {
  send('action', {
    action: 'attack',
    targetId: +document.getElementById('attack-target').value,
    unitType: document.getElementById('attack-unit').value,
    count: +document.getElementById('attack-count').value || 1,
    targetType: document.getElementById('attack-target-type').value
  });
  document.getElementById('action-area').innerHTML = '';
}

function showNuke() {
  if (!privateState?.hasNuke) return;
  if (!globalState.warAllowed) return alert(t('war_forbidden'));
  const targets = publicState.countries.filter(c => c.numStates > 0 && c.id !== myCountryId);
  const topts = targets.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('target')}</label><select id="nuke-target">${topts}</select>
    <button class="btn btn-nuke" onclick="doNuke()">${t('do_nuke')}</button></div>`;
}
function doNuke() {
  send('action', { action:'attack', targetId:+document.getElementById('nuke-target').value, unitType:'nuke', count:1 });
  document.getElementById('action-area').innerHTML = '';
}

function showTransfer() {
  if (!privateState || !publicState) return;
  const targets = publicState.countries.filter(c => c.taken && c.id !== myCountryId);
  if (!targets.length) return alert('—');
  const topts = targets.map(c => `<option value="${c.id}">${c.name} (${c.ownerName})</option>`).join('');
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('target')}</label><select id="transfer-target">${topts}</select>
    <label>${t('amount')}</label><input type="number" id="transfer-amount" value="100" min="1"/>
    <button class="btn btn-primary" onclick="doTransfer()">${t('do_transfer')}</button></div>`;
}
function doTransfer() {
  send('action', { action:'transfer', targetId:+document.getElementById('transfer-target').value, amount:+document.getElementById('transfer-amount').value });
  document.getElementById('action-area').innerHTML = '';
}

function showStatement() {
  if (!privateState) return;
  const left = privateState.statementsLeft ?? 0;
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('statement')} (${t('left_today')}: ${left})</label>
    <textarea id="statement-text" rows="3" maxlength="300" style="width:100%;padding:8px;border-radius:8px;border:1px solid #e2e8f0"></textarea>
    <button class="btn btn-primary" onclick="doStatement()" ${left<=0?'disabled':''}>${t('do_statement')}</button></div>`;
}
function doStatement() {
  const text = document.getElementById('statement-text').value.trim();
  if (!text) return;
  send('action', { action:'statement', text });
  document.getElementById('action-area').innerHTML = '';
}

function showChangePass() {
  document.getElementById('action-area').innerHTML = `<div class="action-form">
    <label>${t('password')}</label>
    <input type="password" id="new-pass" maxlength="30"/>
    <button class="btn btn-primary" onclick="doChangePass()">${t('change_pass')}</button></div>`;
}
function doChangePass() {
  const password = document.getElementById('new-pass').value;
  if (password.length < 3) return alert('min 3');
  send('action', { action: 'change_password', password });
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
}

function updateAdminStatus() {
  const el = document.getElementById('admin-status');
  if (!el) return;
  let phase = t('phase_peace');
  if (globalState.phase === 'war') phase = t('phase_war');
  if (globalState.phase === 'timed_war') phase = t('phase_timed');
  el.innerHTML = phase;
}

function populateAdminCountrySelect() {
  const sel = document.getElementById('admin-country');
  if (!sel || !publicState) return;
  sel.innerHTML = publicState.countries.map(c =>
    `<option value="${c.id}">${c.name} ${c.ownerName?'('+c.ownerName+')':''} ${c.hasNuke?'☢️':''}</option>`
  ).join('');
}

function renderAdminStatements() {
  const el = document.getElementById('admin-statements');
  if (!el || !publicState) return;
  el.innerHTML = (publicState.statements || []).slice().reverse().map((s, i) =>
    `<div class="statement ${s.fromType==='un'?'un':''}"><strong>${s.from}</strong>: ${s.text}</div>`
  ).join('') || '—';
}

function adminSetPhase(phase) { send('admin_action', { action:'set_phase', phase }); }
function adminStartTimedWar() { send('admin_action', { action:'start_timed_war', minutes:+document.getElementById('war-minutes').value||30 }); }
function adminGiveNuke() { send('admin_action', { action:'give_nuke', countryId:+document.getElementById('admin-country').value }); }
function adminRemoveNuke() { send('admin_action', { action:'remove_nuke', countryId:+document.getElementById('admin-country').value }); }
function adminGiveMoney() {
  send('admin_action', { action:'give_money', countryId:+document.getElementById('admin-country').value, amount:+document.getElementById('admin-money').value });
}
function adminGiveUnit() {
  send('admin_action', { action:'give_unit', countryId:+document.getElementById('admin-country').value, unitType:document.getElementById('admin-unit').value, count:+document.getElementById('admin-unit-count').value||1 });
}
function adminGiveBuilding() {
  send('admin_action', { action:'give_building', countryId:+document.getElementById('admin-country').value, buildingType:document.getElementById('admin-building').value, count:+document.getElementById('admin-building-count').value||1 });
}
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

connect();
applyLang();
