
/* =========================================================
   1. 30 CALM UNIQUE SKINCARE PHOTOS
   ========================================================= */
const CALM_DAY_PHOTOS = [
  '8989957','29675498','12322943','6948179','8533219',
  '12322949','6948173','7814990','13641259','13964620',
  '31403898','4672617','8166824','5240609','11179695',
  '7796166','34939751','12322958','30899461','16378479',
  '30229014','30473042','6690857','6619477','14473477',
  '4906289','5928031','37240354','6690170','14438268'
].map(id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=900`);

const PHASE1_WEEKS = [
  { week: 1, title: 'Initial Phase' },
  { week: 2, title: 'Cellular Adaptation' },
  { week: 3, title: 'Texture & Balance' },
  { week: 4, title: 'Deep Barrier Lock' }
];

/* =========================================================
   2. STATE & PERSISTENCE
   ========================================================= */
const STORAGE_KEY = 'lumiere_v4_state';
function toDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function makeDefaultState() {
  return {
    createdDate: toDateKey(new Date()),
    products: [],
    vault: [],
    logs: [],
    lastAM: [],
    lastPM: [],
    v18EmptyMigrated: true,
    goalDays: 14,
    onboardingDone: false,
    water: { goalLiters: 2, stepMl: 200, daily: {} },
    profile: { name: '', age: 18, gender: 'Male', skinType: 'Oily', customPhoto: '' },
    reminders: [
      { id: 'MORNING', time: '07:00', enabled: true, title: 'Your skin is still asleep', message: 'Heyy you woke up already, but your skin is still sleeping beneath a layer of dead cells. Complete your skincare to peel them off.' },
      { id: 'UV', time: '10:00', enabled: true, title: 'Warning: The sun is attacking', message: 'Warning ⚠️ The sun is attacking your skin. Prepare quickly and set up the barriers—apply your sunscreen so you can look directly in the eyes of the sun.' },
      { id: 'BATH', time: '13:00', enabled: true, title: 'Post-bath hydration lock', message: 'Heyyy you bathed already and wow you cleansed your face also! Now quickly apply that moisturizer—didn’t you want glass skin?' },
      { id: 'NIGHT', time: '20:00', enabled: true, title: 'Night shift skin repair', message: 'Your skin cells are clocking in for the night shift. Don’t send them to work empty-handed—apply your serum and seal the barrier.' }
    ]
  };
}

let state = loadState();
let authState = { signedIn: false, name: '', email: '', photo: '' };
let lastUndoSnapshot = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('lumiere_v3_state');
    if (raw) {
      const parsed = JSON.parse(raw);
      const def = makeDefaultState();
      let prods = Array.isArray(parsed.products) ? parsed.products : [];
      if (!parsed.v18EmptyMigrated) {
        const defaultIds = new Set(['p1', 'p2', 'p3', 'p4']);
        const onlyOldDefaults = prods.length > 0 && prods.every(p => defaultIds.has(p.id) && !p.imageUrl);
        if (onlyOldDefaults) prods = [];
      }
      return {
        ...def, ...parsed,
        products: prods,
        v18EmptyMigrated: true,
        goalDays: parsed.goalDays || 14,
        onboardingDone: parsed.onboardingDone === true,
        water: { ...def.water, ...(parsed.water || {}) },
        profile: { ...def.profile, ...(parsed.profile || {}) },
        reminders: Array.isArray(parsed.reminders) && parsed.reminders.length === 4 ? parsed.reminders : def.reminders
      };
    }
  } catch (e) {}
  return makeDefaultState();
}

function saveState(syncCloud = true) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  if (syncCloud && window.AndroidBridge && window.AndroidBridge.syncStateToCloud) {
    window.AndroidBridge.syncStateToCloud(JSON.stringify(state));
  }
}

function haptic(type) {
  if (window.AndroidBridge && window.AndroidBridge.haptic) window.AndroidBridge.haptic(type);
  else if (navigator.vibrate) navigator.vibrate(type === 'success' ? [18, 36, 28] : 10);
}

function playWaterSound(isAdd = true) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    if (isAdd) {
      [420, 620, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.045);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.42, now + idx * 0.045 + 0.09);
        gain.gain.setValueAtTime(0.001, now + idx * 0.045);
        gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.045 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.045 + 0.14);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + idx * 0.045); osc.stop(now + idx * 0.045 + 0.15);
      });
    } else {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.11);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.13);
    }
  } catch (e) {}
}

window.showToast = function(title, body, showUndo = false) {
  document.getElementById('toastTitle').textContent = title;
  document.getElementById('toastBody').textContent = body;
  document.getElementById('toastUndoBtn').style.display = showUndo ? 'inline-block' : 'none';
  const el = document.getElementById('toastBanner');
  el.classList.toggle('has-undo', Boolean(showUndo));
  el.classList.add('show');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, showUndo ? 4800 : 3000);
};

function showBottomSnackbar(msg) {
  const el = document.getElementById('bottomSnackbar');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window._snackTimer);
  window._snackTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

/* =========================================================
   3. HOME SCREEN & JOURNEY PHASES SCREEN
   ========================================================= */
function getDaysElapsed() {
  const start = new Date((state.createdDate || toDateKey(new Date())) + 'T00:00:00');
  const today = new Date(toDateKey(new Date()) + 'T00:00:00');
  return Math.max(0, Math.floor((today - start) / (1000 * 60 * 60 * 24)));
}

let activePhase = getClockPhase();
let viewingPhase = getClockPhase();
let viewingPhaseManual = false;
let selectedWeekDayIdx = 0; // 0..6 within current week
let heroCarouselBound = false;
let lastJustCompletedKey = null;
let ritualTargetDateKey = toDateKey(new Date());
let ritualTargetPhase = getClockPhase();
let pendingStreakBefore = { am: 0, pm: 0 };

function computePhaseStreak(phase) {
  let s = 0;
  const d = new Date();
  for (let i = 0; i < 365; i++) {
    const ph = getDayPhases(toDateKey(d));
    const hit = phase === 'AM' ? ph.am : ph.pm;
    if (hit) s++;
    else if (i > 0) break;
    d.setDate(d.getDate() - 1);
  }
  return s;
}

function getClockPhase(dateObj = new Date()) {
  const h = dateObj.getHours();
  return (h >= 4 && h < 16) ? 'AM' : 'PM';
}

/* Gradual Real-Clock Circadian Theme Engine (4 AM - 4 PM Warm Sunny Day <-> 4 PM - 4 AM Cool Dark Night) */
function computeNightBlend(dateObj = new Date()) {
  const mins = dateObj.getHours() * 60 + dateObj.getMinutes();
  // Smooth 90-min dawn transition around 04:00 (240m: 195m -> 285m)
  // Smooth 90-min dusk transition around 16:00 (960m: 915m -> 1005m)
  if (mins >= 285 && mins <= 915) return 0; // Full Day
  if (mins >= 1005 || mins <= 195) return 1; // Full Night
  if (mins > 915 && mins < 1005) return (mins - 915) / 90; // Dusk: 0 -> 1
  return 1 - (mins - 195) / 90; // Dawn: 1 -> 0
}

function lerpRGB(a, b, t) {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function applyCircadianTheme() {
  const now = new Date();
  activePhase = getClockPhase(now);
  const t = computeNightBlend(now);
  const root = document.documentElement;
  root.style.setProperty('--circ-night', t.toFixed(3));
  // Faint warm sunny alabaster (Day) -> faint cool icy-slate mist (Night)
  root.style.setProperty('--bg', lerpRGB([253, 250, 244], [236, 242, 249], t));
  root.style.setProperty('--surface', lerpRGB([255, 255, 255], [248, 251, 255], t));
  root.style.setProperty('--surface-soft', lerpRGB([248, 244, 236], [229, 237, 247], t));
  root.style.setProperty('--ink', lerpRGB([24, 22, 18], [15, 23, 42], t));
  root.style.setProperty('--ink-2', lerpRGB([92, 82, 68], [51, 65, 85], t));
  root.style.setProperty('--ink-3', lerpRGB([148, 136, 118], [100, 116, 139], t));
  document.body.classList.toggle('is-night-clock', activePhase === 'PM');
}

function getLogPeriod(log) {
  if (log && (log.period === 'AM' || log.period === 'PM')) return log.period;
  const h = log && log.ts ? new Date(log.ts).getHours() : 9;
  return (h >= 4 && h < 16) ? 'AM' : 'PM';
}

function getDayPhases(dateKey) {
  const logs = state.logs.filter(l => l.date === dateKey);
  let am = false, pm = false;
  logs.forEach(l => {
    const p = getLogPeriod(l);
    if (p === 'AM') am = true;
    else pm = true;
  });
  return { am, pm, both: am && pm, any: am || pm, logs };
}

function selectHeroDay(dayIdx, smooth = true) {
  selectedWeekDayIdx = Math.max(0, Math.min(6, dayIdx));
  updateWeekSelectedHighlight();
  const carousel = document.getElementById('heroCarousel');
  const card = document.getElementById('heroSlide_' + selectedWeekDayIdx);
  if (carousel && card) {
    const left = Math.max(0, card.offsetLeft - 16);
    carousel.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  }
}

function updateWeekSelectedHighlight() {
  const activeRowId = viewingPhase === 'PM' ? 'weekDaysRowNight' : 'weekDaysRowDay';
  const inactiveRowId = viewingPhase === 'PM' ? 'weekDaysRowDay' : 'weekDaysRowNight';
  document.querySelectorAll(`#${inactiveRowId} .day-col`).forEach(el => el.classList.remove('is-selected'));
  document.querySelectorAll(`#${activeRowId} .day-col`).forEach((el, idx) => {
    el.classList.toggle('is-selected', idx === selectedWeekDayIdx);
  });
}

function selectWeekPhaseDay(phase, dayIdx) {
  haptic('light');
  viewingPhase = phase;
  viewingPhaseManual = true;
  selectedWeekDayIdx = Math.max(0, Math.min(6, dayIdx));
  renderHome(true);
}

function toggleCardPhase(targetPhase, dayIdx) {
  haptic('light');
  viewingPhase = targetPhase;
  viewingPhaseManual = true;
  selectedWeekDayIdx = Math.max(0, Math.min(6, dayIdx));
  renderHome(true);
}

function startRitualForCard(dateKey, phase) {
  ritualTargetDateKey = dateKey;
  ritualTargetPhase = phase;
  activePhase = phase;
  openRitualSelector();
}

function bindHeroCarouselScroll() {
  if (heroCarouselBound) return;
  const carousel = document.getElementById('heroCarousel');
  if (!carousel) return;
  heroCarouselBound = true;
  let tmr = null;
  carousel.addEventListener('scroll', () => {
    clearTimeout(tmr);
    tmr = setTimeout(() => {
      const cards = carousel.querySelectorAll('.hero-slide-card');
      if (!cards.length) return;
      const center = carousel.scrollLeft + carousel.clientWidth / 2;
      let bestIdx = selectedWeekDayIdx, bestDist = Infinity;
      cards.forEach((c, idx) => {
        const cCenter = c.offsetLeft + c.offsetWidth / 2;
        const dist = Math.abs(cCenter - center);
        if (dist < bestDist) { bestDist = dist; bestIdx = idx; }
      });
      if (bestIdx !== selectedWeekDayIdx) {
        selectedWeekDayIdx = bestIdx;
        haptic('light');
        updateWeekSelectedHighlight();
      }
    }, 55);
  }, { passive: true });
}

function renderHome(keepSelection = false) {
  applyCircadianTheme();
  bindHeroCarouselScroll();

  const daysElapsed = getDaysElapsed();
  const currentDayNum = daysElapsed + 1;
  const currentWeekNum = Math.floor(daysElapsed / 7) + 1;
  const weekStartOffset = (currentWeekNum - 1) * 7;
  const todayInWeekIdx = daysElapsed % 7;

  if (!keepSelection) {
    selectedWeekDayIdx = todayInWeekIdx;
    if (!viewingPhaseManual) viewingPhase = activePhase;
  }

  const today = new Date();
  const todayKey = toDateKey(today);
  const yest = new Date(today);
  yest.setDate(today.getDate() - 1);
  const yesterdayKey = toDateKey(yest);

  const isPM = viewingPhase === 'PM';
  const phaseNum = currentWeekNum <= 4 ? 1 : 2;

  document.getElementById('homeDateSub').textContent = today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  document.getElementById('homeWeekTitle').textContent = `Week ${currentWeekNum}`;
  document.getElementById('homeWeekSub').textContent = phaseNum === 1 ? 'Phase 1 • Barrier Foundation' : 'Phase 2 • Luminous Refinement';

  // Update Top Week Card Day & Night Streak Pills
  const amStreak = computePhaseStreak('AM');
  const pmStreak = computePhaseStreak('PM');
  const dStrEl = document.getElementById('homeDayStreakNum');
  const nStrEl = document.getElementById('homeNightStreakNum');
  if (dStrEl) dStrEl.textContent = String(amStreak);
  if (nStrEl) nStrEl.textContent = String(pmStreak);

  const dayLbl = document.getElementById('weekPhaseDayLabel');
  const nightLbl = document.getElementById('weekPhaseNightLabel');
  if (dayLbl) dayLbl.textContent = `Phase ${phaseNum} (Day)`;
  if (nightLbl) nightLbl.textContent = `Phase ${phaseNum} (Night)`;

  const dayBlk = document.getElementById('weekPhaseDayBlock');
  const nightBlk = document.getElementById('weekPhaseNightBlock');
  if (dayBlk) dayBlk.classList.toggle('active-phase-row', !isPM);
  if (nightBlk) nightBlk.classList.toggle('active-phase-row', isPM);

  const startBase = new Date((state.createdDate || todayKey) + 'T00:00:00');
  let weekDoneCount = 0;
  let dayRowHtml = '', nightRowHtml = '', carouselHtml = '';

  const validIds = new Set(state.products.map(p => p.id));
  const phaseStepsCount = isPM
    ? ((state.lastPM || []).filter(id => validIds.has(id)).length || state.products.length)
    : ((state.lastAM || []).filter(id => validIds.has(id)).length || state.products.length);

  for (let i = 0; i < 7; i++) {
    const dayNum = weekStartOffset + i + 1;
    const d = new Date(startBase);
    d.setDate(startBase.getDate() + weekStartOffset + i);
    const key = toDateKey(d);
    const isToday = key === todayKey;
    const isYesterday = key === yesterdayKey;
    const isAccessible = isToday || isYesterday;
    const ph = getDayPhases(key);
    if (ph.any) weekDoneCount++;

    const tickSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;

    dayRowHtml += `
      <div class="day-col ${isToday ? 'is-today' : ''} ${ph.am ? 'is-done' : ''} ${!isPM && i === selectedWeekDayIdx ? 'is-selected' : ''}" onclick="selectWeekPhaseDay('AM', ${i})">
        <div class="today-pointer"></div>
        <div class="day-circle">${ph.am ? tickSvg : dayNum}</div>
      </div>
    `;
    nightRowHtml += `
      <div class="day-col ${isToday ? 'is-today' : ''} ${ph.pm ? 'is-done-night' : ''} ${isPM && i === selectedWeekDayIdx ? 'is-selected' : ''}" onclick="selectWeekPhaseDay('PM', ${i})">
        <div class="today-pointer"></div>
        <div class="day-circle">${ph.pm ? tickSvg : dayNum}</div>
      </div>
    `;

    const isPhaseDone = isPM ? ph.pm : ph.am;
    const photoIdx = isPM ? ((dayNum + 7) % CALM_DAY_PHOTOS.length) : ((dayNum - 1) % CALM_DAY_PHOTOS.length);
    const photoUrl = CALM_DAY_PHOTOS[photoIdx];
    const justWon = (lastJustCompletedKey === (key + '_' + viewingPhase));

    const dateShort = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const topPill = isToday
      ? `Today • ${isPM ? 'Night' : 'Day'}`
      : isYesterday
        ? `Yesterday • ${isPM ? 'Night' : 'Day'}`
        : `Week ${currentWeekNum} • ${dateShort}`;
    const cardTitle = isPM ? `Night ${dayNum}` : `Day ${dayNum}`;
    const cardSub = isPhaseDone
      ? (isPM ? 'Night repair completed' : 'Morning protection completed')
      : isYesterday
        ? `Missed ${isPM ? 'Night' : 'Day'}? Log it now`
        : `${phaseStepsCount} product${phaseStepsCount === 1 ? '' : 's'} ready • ${isPM ? 'Evening Repair' : 'Morning Glow'}`;

    const switchPhaseChip = isAccessible ? `
      <button class="hero-flip-phase-chip" onclick="event.stopPropagation();toggleCardPhase('${isPM ? 'AM' : 'PM'}', ${i})">
        ${isPM ? '☀ View Day' : '☾ View Night'}
      </button>
    ` : '';

    carouselHtml += `
      <div class="hero-card hero-slide-card ${isPM ? 'night-mode' : ''} ${isPhaseDone ? 'is-completed' : ''} ${justWon ? 'just-won' : ''}" id="heroSlide_${i}">
        <img src="${photoUrl}" class="hero-img" alt="${cardTitle}" />
        <div class="hero-scrim"></div>
        ${isPhaseDone ? `<div class="hero-done-tint"></div>` : ''}
        <div class="hero-content">
          <div class="hero-top-row-v21">
            <div class="hero-top-pill">${topPill}</div>
            ${switchPhaseChip}
          </div>
          ${isPhaseDone ? `
            <div class="hero-win-center">
              <div class="hero-win-circle ${justWon ? 'animate-win' : ''}">
                <svg class="hero-win-svg" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
              <div class="hero-win-label">${cardTitle} Complete</div>
            </div>
            <div class="hero-done-footer">
              ${isAccessible ? `
                <button class="hero-repeat-btn" onclick="startRitualForCard('${key}', '${viewingPhase}')">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                  <span>Do it again</span>
                </button>
              ` : ''}
            </div>
          ` : (isAccessible ? `
            <div>
              <div class="hero-day-title">${cardTitle}</div>
              <div class="hero-day-sub">${cardSub}</div>
              <div class="liquid-slider hero-theme" id="heroLiquidTrack_${i}">
                <canvas class="liquid-canvas" id="heroLiquidCanvas_${i}"></canvas>
                <div class="liquid-slider-label" id="heroLiquidLabel_${i}">
                  <span>Slide to start ${isPM ? 'Night' : 'Day'}</span>
                  <span class="liquid-slider-chevrons">››</span>
                </div>
                <div class="liquid-thumb" id="heroLiquidThumb_${i}">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
                </div>
              </div>
            </div>
          ` : `
            <div>
              <div class="hero-day-title">${cardTitle}</div>
              <div class="hero-day-sub">${cardSub}</div>
              <button class="hero-view-day-btn" onclick="openDayPreview(${dayNum})">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                <span>View ${cardTitle}</span>
              </button>
            </div>
          `)}
        </div>
      </div>
    `;
  }

  document.getElementById('weekDaysRowDay').innerHTML = dayRowHtml;
  document.getElementById('weekDaysRowNight').innerHTML = nightRowHtml;
  document.getElementById('homeWeekDoneBadge').textContent = `${weekDoneCount} / 7 Days`;
  document.getElementById('heroCarousel').innerHTML = carouselHtml;

  // Bind liquid sliders on accessible uncompleted hero cards
  heroCardSliders = [];
  for (let i = 0; i < 7; i++) {
    const trk = document.getElementById('heroLiquidTrack_' + i);
    if (trk) {
      const d = new Date(startBase);
      d.setDate(startBase.getDate() + weekStartOffset + i);
      const cardDateKey = toDateKey(d);
      const cardPhase = viewingPhase;
      const s = createLiquidSlider({
        trackId: 'heroLiquidTrack_' + i,
        canvasId: 'heroLiquidCanvas_' + i,
        thumbId: 'heroLiquidThumb_' + i,
        labelId: 'heroLiquidLabel_' + i,
        color: isPM ? '#1E3A5F' : '#0F766E',
        colorLight: isPM ? '#38BDF8' : '#5EEAD4',
        onComplete: () => {
          startRitualForCard(cardDateKey, cardPhase);
          setTimeout(() => s.reset(), 320);
        }
      });
      heroCardSliders.push(s);
    }
  }

  requestAnimationFrame(() => selectHeroDay(selectedWeekDayIdx, false));
  if (lastJustCompletedKey) {
    setTimeout(() => { lastJustCompletedKey = null; }, 2200);
  }
  renderWaterWidgets(false);
}

/* Journey Phases Screen (Multi-Week Independent Expand) */
let expandedWeeks = new Set([1]);

function openJourneyScreen() {
  haptic('light');
  const curW = Math.min(4, Math.floor(getDaysElapsed() / 7) + 1);
  expandedWeeks.add(curW);
  renderJourneyScreen();
  document.getElementById('journeyScreen').classList.add('open');
}
function closeJourneyScreen() {
  document.getElementById('journeyScreen').classList.remove('open');
}
function toggleWeekExpand(weekNum) {
  haptic('light');
  if (expandedWeeks.has(weekNum)) expandedWeeks.delete(weekNum);
  else expandedWeeks.add(weekNum);
  renderJourneyScreen();
}

function getPhase1CompletedDays() {
  const startBase = new Date((state.createdDate || toDateKey(new Date())) + 'T00:00:00');
  let done = 0;
  for (let i = 0; i < 28; i++) {
    const d = new Date(startBase);
    d.setDate(startBase.getDate() + i);
    if (state.logs.some(l => l.date === toDateKey(d))) done++;
  }
  return done;
}

function renderJourneyScreen() {
  const currentDayNum = getDaysElapsed() + 1;
  const startBase = new Date((state.createdDate || toDateKey(new Date())) + 'T00:00:00');
  const p1Done = getPhase1CompletedDays();
  const daysLeft = Math.max(0, 28 - p1Done);

  document.getElementById('journeyHeroImg').src = CALM_DAY_PHOTOS[0];
  document.getElementById('journeyDaysLeft').textContent = daysLeft > 0 ? `${daysLeft} days left in Phase 1` : 'Phase 1 Completed!';
  document.getElementById('journeyProgressFill').style.width = `${Math.max(4, Math.round((p1Done / 28) * 100))}%`;

  document.getElementById('phase1WeeksList').innerHTML = PHASE1_WEEKS.map(w => {
    const isExp = expandedWeeks.has(w.week);
    let daysHtml = '';
    for (let i = 0; i < 7; i++) {
      const dayNum = (w.week - 1) * 7 + i + 1;
      const d = new Date(startBase);
      d.setDate(startBase.getDate() + dayNum - 1);
      const ph = getDayPhases(toDateKey(d));
      const isDone = ph.any;
      const isToday = dayNum === currentDayNum;
      const thumbUrl = CALM_DAY_PHOTOS[(dayNum - 1) % CALM_DAY_PHOTOS.length];
      let statusLabel = isToday ? 'Today' : dayNum < currentDayNum ? 'Missed' : 'Upcoming';
      if (ph.both) statusLabel = 'Day & Night Done';
      else if (ph.am) statusLabel = 'Day Done • Night Pending';
      else if (ph.pm) statusLabel = 'Night Done • Day Pending';
      daysHtml += `
        <div class="journey-day-row">
          <div class="j-day-thumb">
            <img src="${thumbUrl}" alt="" />
            ${ph.both ? `<div class="j-day-tick-overlay"><div class="j-day-tick-circle"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg></div></div>` : ''}
          </div>
          <div style="flex:1;">
            <div class="j-day-label">Day ${dayNum}</div>
            <div class="j-day-status" style="${ph.both ? 'color:var(--green);font-weight:700;' : isDone ? 'color:var(--teal);font-weight:600;' : isToday ? 'color:var(--teal);font-weight:700;' : ''}">
              ${statusLabel}
            </div>
          </div>
        </div>
      `;
    }
    return `
      <div class="week-acc-card ${isExp ? 'expanded' : ''}">
        <div class="week-acc-head" onclick="toggleWeekExpand(${w.week})">
          <div>
            <div class="week-acc-kicker">Week ${w.week}</div>
            <div class="week-acc-title">${w.title}</div>
          </div>
          <svg class="week-acc-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>
        </div>
        <div class="week-acc-body">${daysHtml}</div>
      </div>
    `;
  }).join('');

  const p2Unlocked = p1Done >= 28;
  document.getElementById('phase2MistOverlay').style.display = p2Unlocked ? 'none' : 'flex';
}

function handlePhase2Tap() {
  if (getPhase1CompletedDays() < 28) {
    haptic('medium');
    showBottomSnackbar('First complete Phase 1 to unlock');
  }
}

/* =========================================================
   4. WATER TRACKER: FLUID BOTTLE + OCEAN BG + RULER + 1S ROLLING COUNTER
   ========================================================= */
let mountedMiniLiters = null;
let mountedLargeLiters = null;
let displayedWaterMl = 0;
let waterCountAnimFrame = null;

function getTodayWaterMl() {
  return Number(state.water.daily[toDateKey(new Date())] || 0);
}

function getBottleBounds(liters) {
  if (liters === 1) return { minY: 66, maxY: 242 };
  if (liters === 2) return { minY: 60, maxY: 242 };
  if (liters === 3) return { minY: 64, maxY: 242 };
  return { minY: 66, maxY: 242 };
}

function buildWaterBottleSVG(liters, fillRatio, uid, showTicks = true) {
  const pct = Math.min(1, Math.max(0, fillRatio));
  const wavePath = `M -60 0 Q -30 -6 0 0 T 60 0 T 120 0 T 180 0 T 240 0 T 300 0 L 300 280 L -60 280 Z`;
  const { minY, maxY } = getBottleBounds(liters);
  let bodyPath = '', capMarkup = '', extraMarkup = '', ticksMarkup = '';

  if (liters === 1) {
    bodyPath = `M 72 64 C 72 52, 82 48, 86 44 L 114 44 C 118 48, 128 52, 128 64 L 128 232 C 128 242, 120 246, 110 246 L 90 246 C 80 246, 72 242, 72 232 Z`;
    capMarkup = `<rect x="84" y="24" width="32" height="18" rx="5" fill="#1E293B" /><rect x="82" y="40" width="36" height="5" rx="2" fill="#94A3B8" />`;
    if (showTicks) ticksMarkup = `<line x1="78" y1="110" x2="88" y2="110" stroke="#94A3B8" stroke-width="1.5"/><line x1="78" y1="154" x2="90" y2="154" stroke="#94A3B8" stroke-width="1.5"/><line x1="78" y1="198" x2="88" y2="198" stroke="#94A3B8" stroke-width="1.5"/><text x="93" y="158" font-size="9" fill="#64748B" font-weight="600">500ml</text>`;
  } else if (liters === 2) {
    bodyPath = `M 62 72 C 62 56, 76 50, 82 44 L 118 44 C 124 50, 138 56, 138 72 L 138 118 C 134 134, 134 156, 138 172 L 138 230 C 138 242, 128 246, 116 246 L 84 246 C 72 246, 62 242, 62 230 L 62 172 C 66 156, 66 134, 62 118 Z`;
    capMarkup = `<rect x="78" y="22" width="44" height="20" rx="7" fill="#1E293B" /><path d="M 116 22 L 128 16 L 131 22 L 120 28 Z" fill="#2563EB" /><rect x="76" y="40" width="48" height="6" rx="3" fill="#CBD5E1" />`;
    if (showTicks) ticksMarkup = `<line x1="68" y1="106" x2="80" y2="106" stroke="#94A3B8" stroke-width="1.5"/><line x1="69" y1="150" x2="84" y2="150" stroke="#94A3B8" stroke-width="1.5"/><line x1="68" y1="196" x2="80" y2="196" stroke="#94A3B8" stroke-width="1.5"/><text x="87" y="154" font-size="9" fill="#64748B" font-weight="600">1L</text>`;
  } else if (liters === 3) {
    bodyPath = `M 48 82 C 48 62, 68 54, 78 46 L 122 46 C 132 54, 152 62, 152 82 L 152 226 C 152 240, 140 246, 126 246 L 74 246 C 60 246, 48 240, 48 226 Z`;
    capMarkup = `<rect x="76" y="24" width="48" height="20" rx="6" fill="#1E293B" /><rect x="74" y="42" width="52" height="6" rx="3" fill="#CBD5E1" />`;
    extraMarkup = `<path d="M 152 94 L 166 94 C 174 94, 178 100, 178 110 L 178 176 C 178 186, 174 192, 166 192 L 152 192" fill="none" stroke="#CBD5E1" stroke-width="10" stroke-linecap="round"/><path d="M 152 94 L 166 94 C 174 94, 178 100, 178 110 L 178 176 C 178 186, 174 192, 166 192 L 152 192" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>`;
    if (showTicks) ticksMarkup = `<line x1="56" y1="122" x2="70" y2="122" stroke="#94A3B8" stroke-width="1.5"/><text x="74" y="125" font-size="9" fill="#64748B" font-weight="600">2L</text><line x1="56" y1="184" x2="70" y2="184" stroke="#94A3B8" stroke-width="1.5"/><text x="74" y="187" font-size="9" fill="#64748B" font-weight="600">1L</text>`;
  } else {
    bodyPath = `M 36 86 C 36 64, 60 54, 76 48 L 124 48 C 140 54, 164 64, 164 86 L 164 226 C 164 240, 152 246, 136 246 L 64 246 C 48 246, 36 240, 36 226 Z`;
    capMarkup = `<rect x="72" y="22" width="56" height="22" rx="6" fill="#1E293B" /><rect x="68" y="42" width="64" height="7" rx="3" fill="#CBD5E1" />`;
    extraMarkup = `<path d="M 164 96 L 178 96 C 186 96, 190 104, 190 116 L 190 184 C 190 196, 186 202, 178 202 L 164 202" fill="none" stroke="#94A3B8" stroke-width="12" stroke-linecap="round"/><path d="M 164 96 L 178 96 C 186 96, 190 104, 190 116 L 190 184 C 190 196, 186 202, 178 202 L 164 202" fill="none" stroke="#F1F5F9" stroke-width="6" stroke-linecap="round"/>`;
    if (showTicks) ticksMarkup = `<line x1="44" y1="108" x2="58" y2="108" stroke="#94A3B8" stroke-width="1.5"/><text x="62" y="111" font-size="9" fill="#64748B" font-weight="600">3L</text><line x1="44" y1="152" x2="58" y2="152" stroke="#94A3B8" stroke-width="1.5"/><text x="62" y="155" font-size="9" fill="#64748B" font-weight="600">2L</text><line x1="44" y1="196" x2="58" y2="196" stroke="#94A3B8" stroke-width="1.5"/><text x="62" y="199" font-size="9" fill="#64748B" font-weight="600">1L</text>`;
  }

  const fillY = maxY - (maxY - minY) * pct;

  return `
  <svg viewBox="0 0 206 264" width="100%" height="100%">
    <defs>
      <clipPath id="wClip_${uid}"><path d="${bodyPath}" /></clipPath>
      <linearGradient id="wGrad_${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#60A5FA" stop-opacity="0.92"/>
        <stop offset="100%" stop-color="#2563EB" stop-opacity="0.95"/>
      </linearGradient>
    </defs>
    <ellipse cx="100" cy="252" rx="${liters >= 3 ? 64 : 42}" ry="7" fill="rgba(37, 99, 235, 0.14)" />
    ${extraMarkup}
    ${capMarkup}
    <path d="${bodyPath}" fill="rgba(255, 255, 255, 0.85)" stroke="#CBD5E1" stroke-width="2.4" />
    <g clip-path="url(#wClip_${uid})">
      <g class="water-fill-group" id="waterFillGroup_${uid}" style="transform: translateY(${fillY.toFixed(1)}px);">
        <g class="wave-loop-2" opacity="0.45"><path d="${wavePath}" fill="#93C5FD" /></g>
        <g class="wave-loop-1"><path d="${wavePath}" fill="url(#wGrad_${uid})" /></g>
        <circle cx="88" cy="26" r="3" fill="rgba(255,255,255,0.5)" class="anim-bubble" />
        <circle cx="114" cy="48" r="2.2" fill="rgba(255,255,255,0.45)" class="anim-bubble" style="animation-delay:0.9s;" />
      </g>
    </g>
    ${ticksMarkup}
    <path d="${bodyPath}" fill="none" stroke="rgba(15, 23, 42, 0.14)" stroke-width="2" />
    <line x1="${liters === 4 ? 50 : liters === 3 ? 60 : 76}" y1="78" x2="${liters === 4 ? 50 : liters === 3 ? 60 : 76}" y2="226" stroke="rgba(255,255,255,0.72)" stroke-width="5" stroke-linecap="round" />
  </svg>`;
}

function renderWaterRuler(goalLiters) {
  const totalTicks = 24;
  const labelMap = {};
  if (goalLiters === 1) { labelMap[0] = '1L'; labelMap[6] = '750ml'; labelMap[12] = '500ml'; labelMap[18] = '250ml'; }
  else if (goalLiters === 2) { labelMap[0] = '2L'; labelMap[6] = '1.5L'; labelMap[12] = '1L'; labelMap[18] = '500ml'; }
  else if (goalLiters === 3) { labelMap[0] = '3L'; labelMap[8] = '2L'; labelMap[16] = '1L'; labelMap[20] = '500ml'; }
  else { labelMap[0] = '4L'; labelMap[6] = '3L'; labelMap[12] = '2L'; labelMap[18] = '1L'; labelMap[21] = '500ml'; }

  let html = '';
  for (let i = 0; i <= totalTicks; i++) {
    const lbl = labelMap[i] || '';
    const isMajor = Boolean(lbl) || i % 6 === 0;
    html += `<div class="ruler-tick"><span class="ruler-dash ${isMajor ? 'major' : 'minor'}"></span>${lbl ? `<span class="ruler-lbl">${lbl}</span>` : ''}</div>`;
  }
  document.getElementById('waterRuler').innerHTML = html;
}

function animateWaterCounter(fromVal, toVal) {
  cancelAnimationFrame(waterCountAnimFrame);
  const el = document.getElementById('waterScreenVal');
  if (fromVal === toVal) { el.textContent = toVal; displayedWaterMl = toVal; return; }
  const startTs = performance.now();
  const duration = 1000; // Exact 1-second smooth count
  function tick(now) {
    const t = Math.min(1, (now - startTs) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const cur = Math.round(fromVal + (toVal - fromVal) * eased);
    el.textContent = cur;
    displayedWaterMl = cur;
    if (t < 1) waterCountAnimFrame = requestAnimationFrame(tick);
  }
  waterCountAnimFrame = requestAnimationFrame(tick);
}

function renderWaterWidgets(animateCount = false) {
  const intake = getTodayWaterMl();
  const goalLiters = state.water.goalLiters || 2;
  const goalMl = goalLiters * 1000;
  const remaining = Math.max(0, goalMl - intake);
  const ratio = Math.min(1, Math.max(0, intake / goalMl));
  const pct = Math.min(100, Math.round(ratio * 100));
  const { minY, maxY } = getBottleBounds(goalLiters);
  const targetY = (maxY - (maxY - minY) * ratio).toFixed(1);

  // Home Card
  document.getElementById('homeWaterVal').textContent = `${intake} ml`;
  document.getElementById('homeWaterMeta').textContent = remaining > 0
    ? `Goal: ${goalMl} ml • ${remaining} ml left`
    : `Goal: ${goalMl} ml • Completed!`;
  document.getElementById('homeWaterPct').textContent = `${pct}% • ${goalLiters}L`;

  if (mountedMiniLiters !== goalLiters) {
    document.getElementById('homeWaterBottleMini').innerHTML = buildWaterBottleSVG(goalLiters, ratio, 'homeMini', false);
    mountedMiniLiters = goalLiters;
  } else {
    const miniG = document.getElementById('waterFillGroup_homeMini');
    if (miniG) miniG.style.transform = `translateY(${targetY}px)`;
  }

  // Full-Screen Water Tracker (keep SVG mounted for fluid liquid glide!)
  if (animateCount) animateWaterCounter(displayedWaterMl, intake);
  else { displayedWaterMl = intake; document.getElementById('waterScreenVal').textContent = intake; }

  document.getElementById('waterGoalLabel').textContent = `Daily goal: ${goalMl} ml`;
  document.getElementById('waterRemCaption').textContent = remaining > 0
    ? `${remaining} ml remaining of your ${goalLiters}L bottle`
    : `Daily ${goalLiters}L hydration goal reached!`;

  if (mountedLargeLiters !== goalLiters) {
    document.getElementById('waterBottleLarge').innerHTML = buildWaterBottleSVG(goalLiters, ratio, 'waterLg', true);
    renderWaterRuler(goalLiters);
    mountedLargeLiters = goalLiters;
  } else {
    const lgG = document.getElementById('waterFillGroup_waterLg');
    if (lgG) lgG.style.transform = `translateY(${targetY}px)`;
  }

  // Faint Blue Ocean rising in the background (0% -> 82% height)
  const oceanPct = intake === 0 ? 0 : Math.min(82, 8 + ratio * 74);
  document.getElementById('oceanBgWrap').style.height = `${oceanPct.toFixed(1)}%`;

  document.querySelectorAll('.goal-drop-opt').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.liters) === goalLiters);
  });
  const step = state.water.stepMl || 200;
  document.getElementById('waterAddStepLabel').textContent = `${step} ml`;
  document.getElementById('waterQtyBadge').textContent = step;
  document.querySelectorAll('.sip-chip').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.ml) === step);
  });
}

function openWaterScreen() {
  haptic('light');
  displayedWaterMl = getTodayWaterMl();
  renderWaterWidgets(false);
  document.getElementById('waterScreen').classList.add('open');
}
function closeWaterScreen() {
  document.getElementById('goalBloomTray').classList.remove('open');
  document.getElementById('goalEditBtn').classList.remove('open');
  document.getElementById('sipPickerTray').classList.remove('open');
  document.getElementById('waterScreen').classList.remove('open');
}
function toggleGoalBloom() {
  haptic('light');
  document.getElementById('goalBloomTray').classList.toggle('open');
  document.getElementById('goalEditBtn').classList.toggle('open');
}
function selectWaterGoal(liters) {
  state.water.goalLiters = liters;
  saveState(); haptic('medium'); playWaterSound(true);
  renderWaterWidgets(false);
  const host = document.getElementById('waterBottleLarge');
  host.classList.add('pop'); setTimeout(() => host.classList.remove('pop'), 260);
  setTimeout(() => {
    document.getElementById('goalBloomTray').classList.remove('open');
    document.getElementById('goalEditBtn').classList.remove('open');
  }, 180);
}
function toggleSipPicker() { haptic('light'); document.getElementById('sipPickerTray').classList.toggle('open'); }
function selectSipStep(ml) {
  state.water.stepMl = ml; saveState(); haptic('light'); renderWaterWidgets(false);
  document.getElementById('sipPickerTray').classList.remove('open');
}
function adjustWater(dir) {
  const key = toDateKey(new Date());
  const step = state.water.stepMl || 200;
  const cur = getTodayWaterMl();
  const next = Math.max(0, Math.min(6000, cur + dir * step));
  if (next === cur) return;
  state.water.daily[key] = next;
  saveState();
  haptic(dir > 0 ? 'medium' : 'light');
  playWaterSound(dir > 0);
  renderWaterWidgets(true);
  const host = document.getElementById('waterBottleLarge');
  host.classList.add('pop'); setTimeout(() => host.classList.remove('pop'), 220);
}

/* =========================================================
   5. START RITUAL SELECTOR (CENTERED 3-TAB + VERTICAL DETAILED CARDS)
   ========================================================= */
let selectedOrder = [];
let activePresetIdx = 0;

function formatEstDate(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
}

function openRitualSelector() {
  if (!state.products.length) { showToast('No Products', 'Add products on the Shelf tab first.'); return; }
  haptic('light');
  const startPreset = activePhase === 'PM' ? 'lastPM' : 'lastAM';
  const startIdx = activePhase === 'PM' ? 1 : 0;
  applyPreset(startPreset, startIdx, false);
  document.getElementById('selectorOverlay').classList.add('open');
}
function closeSelector() { document.getElementById('selectorOverlay').classList.remove('open'); }

function updatePresetTabUI(idx) {
  activePresetIdx = idx;
  document.getElementById('segSliderBg').style.transform = `translateX(${idx * 100}%)`;
  for (let i = 0; i < 3; i++) {
    document.getElementById('segBtn' + i).classList.toggle('active', i === idx);
  }
  const titleEl = document.getElementById('selectorTitle');
  if (titleEl) {
    titleEl.textContent = activePhase === 'PM' ? 'Night Vessels (PM)' : 'Morning Vessels (AM)';
  }
}

function applyPreset(type, idx, vibrate = true) {
  if (vibrate) haptic('light');
  if (type === 'lastAM') activePhase = 'AM';
  else if (type === 'lastPM') activePhase = 'PM';
  updatePresetTabUI(idx);
  const valid = new Set(state.products.map(p => p.id));
  if (type === 'all') selectedOrder = state.products.map(p => p.id);
  else if (type === 'lastAM') selectedOrder = (state.lastAM || []).filter(id => valid.has(id));
  else selectedOrder = (state.lastPM || []).filter(id => valid.has(id));
  if (!selectedOrder.length && state.products.length) {
    selectedOrder = activePhase === 'PM'
      ? state.products.filter(p => p.shape !== 'tube').map(p => p.id)
      : state.products.map(p => p.id);
    if (!selectedOrder.length) selectedOrder = [state.products[0].id];
  }
  renderSelectorVerticalList();
}

function renderSelectorVerticalList() {
  document.getElementById('selectorVerticalList').innerHTML = state.products.map(p => {
    const idx = selectedOrder.indexOf(p.id);
    const sel = idx !== -1;
    const usesLeft = Math.max(0, p.target - p.count);
    const daysLeft = usesLeft; // 1 ritual/day estimate
    const pctUsed = Math.min(100, Math.round((p.count / Math.max(1, p.target)) * 100));
    const estDate = usesLeft === 0 ? 'Completed' : formatEstDate(daysLeft);

    return `
      <div class="v-vessel-card ${sel ? 'selected' : ''}" onclick="toggleSelectVessel('${p.id}')">
        <div class="v-order-circle">${sel ? idx + 1 : ''}</div>
        <div class="v-vessel-thumb">${renderProductThumb(p, 'vsel_' + p.id)}</div>
        <div class="v-vessel-info">
          <div class="v-vessel-name">${p.name}</div>
          <div class="v-vessel-desc">${p.sub}</div>
          <div class="v-vessel-progress-bar">
            <div class="v-vessel-progress-fill" style="width:${pctUsed}%;background:${p.color};"></div>
          </div>
          <div class="v-vessel-metrics">
            <div>${usesLeft} <span class="v-metric-muted">uses left</span></div>
            <div>${daysLeft} <span class="v-metric-muted">days left</span></div>
            <div>${pctUsed}% <span class="v-metric-muted">used</span></div>
            <div><span class="v-metric-muted">Est.</span> ${estDate}</div>
          </div>
        </div>
      </div>
    `;
  }).join('');
  document.getElementById('beginSelectedBtn').textContent = selectedOrder.length
    ? `Begin ${activePhase === 'PM' ? 'Night' : 'Day'} Ritual (${selectedOrder.length} Selected)`
    : 'Select at least 1 vessel';
}

function toggleSelectVessel(id) {
  haptic('light');
  const idx = selectedOrder.indexOf(id);
  if (idx === -1) selectedOrder.push(id);
  else selectedOrder.splice(idx, 1);
  renderSelectorVerticalList();
}

/* =========================================================
   6. ORGANIC LIQUID SLIDE ENGINE + V6 RITUAL & COMPLETE SCREEN
   ========================================================= */
let ritualQueue = [], ritualIdx = 0, ritualCompletedIds = [], ritualSkippedIds = [];
let ritualTimerInterval = null, ritualSecondsLeft = 60, currentStepApplied = false;
let selectedMoodIdx = 1;
let postRitualPhotoUrl = '';
let captureFromComplete = false;

/* Real Organic Liquid Slide Controller (Canvas Wave + Stretching Meniscus + Droplets) */
function createLiquidSlider(opts) {
  const track = document.getElementById(opts.trackId);
  const canvas = document.getElementById(opts.canvasId);
  const thumb = document.getElementById(opts.thumbId);
  const label = document.getElementById(opts.labelId);
  const ctx = canvas.getContext('2d');

  let dragging = false, startX = 0, currentX = 0, targetX = 0, velocity = 0;
  let ratio = 0, lastHapticStage = 0, phase = 0, rafId = null;
  let droplets = [];
  let liquidColor = opts.color || '#2AA89B';
  let liquidColorLight = opts.colorLight || '#5EEAD4';

  function getMetrics() {
    const w = track.clientWidth || 320;
    const h = track.clientHeight || 60;
    const thumbW = thumb.offsetWidth || 50;
    const pad = 5;
    const maxTravel = Math.max(1, w - thumbW - pad * 2);
    return { w, h, thumbW, pad, maxTravel };
  }

  function spawnDroplets(x, h, count, burst = false) {
    for (let i = 0; i < count; i++) {
      droplets.push({
        x: x + (Math.random() - 0.5) * 14,
        y: h * (0.28 + Math.random() * 0.44),
        vx: burst ? (1.5 + Math.random() * 4.5) : (-0.8 - Math.random() * 1.8),
        vy: (Math.random() - 0.5) * (burst ? 4.2 : 1.6),
        r: burst ? (2.5 + Math.random() * 4) : (2 + Math.random() * 3.4),
        life: 1.0
      });
    }
  }

  function renderFrame() {
    const { w, h, thumbW, pad, maxTravel } = getMetrics();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Smooth spring follow when released
    if (!dragging) {
      const diff = targetX - currentX;
      velocity = velocity * 0.72 + diff * 0.24;
      currentX += velocity;
      if (Math.abs(diff) < 0.35 && Math.abs(velocity) < 0.35) {
        currentX = targetX;
        velocity = 0;
      }
    }

    ratio = Math.max(0, Math.min(1, currentX / maxTravel));
    phase += 0.1 + Math.min(0.18, Math.abs(velocity) * 0.015);

    // Morph thumb subtly with velocity for liquid stretch feel
    const stretchX = 1 + Math.min(0.14, Math.abs(velocity) * 0.008);
    const stretchY = 1 / Math.sqrt(stretchX);
    thumb.style.transform = `translate3d(${currentX.toFixed(1)}px, 0, 0) scale(${stretchX.toFixed(3)}, ${stretchY.toFixed(3)})`;
    label.style.opacity = String(Math.max(0, 1 - ratio * 1.65));

    const leadX = pad + thumbW * 0.52 + currentX;
    if (currentX > 2 || droplets.length > 0) {
      // Back translucent wave surge
      const gradBack = ctx.createLinearGradient(0, 0, Math.max(60, leadX + 24), 0);
      gradBack.addColorStop(0, liquidColorLight);
      gradBack.addColorStop(1, liquidColor);

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.max(0, leadX - 6), 0);
      const bulge = Math.min(22, 7 + Math.abs(velocity) * 0.7 + ratio * 8);
      for (let y = 0; y <= h; y += 4) {
        const ny = y / h;
        const arc = Math.sin(ny * Math.PI);
        const ripple = Math.sin(ny * 7.5 + phase) * (3.2 + ratio * 2.5);
        const x = leadX + arc * bulge + ripple;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = gradBack;
      ctx.fill();

      // Main vivid liquid body with flowing organic meniscus edge
      const gradMain = ctx.createLinearGradient(0, 0, Math.max(60, leadX + 12), 0);
      gradMain.addColorStop(0, liquidColor);
      gradMain.addColorStop(0.65, liquidColorLight);
      gradMain.addColorStop(1, liquidColor);

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.max(0, leadX - 10), 0);
      for (let y = 0; y <= h; y += 4) {
        const ny = y / h;
        const arc = Math.sin(ny * Math.PI);
        const ripple = Math.sin(ny * 9 - phase * 1.25) * (2.6 + Math.min(4, Math.abs(velocity) * 0.2));
        const x = leadX - 4 + arc * (bulge * 0.85) + ripple;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = gradMain;
      ctx.fill();

      // Specular liquid sheen ribbon along top inside liquid
      ctx.beginPath();
      ctx.moveTo(14, h * 0.24);
      ctx.quadraticCurveTo(leadX * 0.5, h * 0.14 + Math.sin(phase) * 2.5, Math.max(18, leadX - 12), h * 0.26);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.globalAlpha = Math.min(0.75, ratio * 1.4);
      ctx.stroke();
    }

    // Animate trailing / splashing liquid droplets
    for (let i = droplets.length - 1; i >= 0; i--) {
      const d = droplets[i];
      d.x += d.vx;
      d.y += d.vy;
      d.life -= 0.045;
      if (d.life <= 0) { droplets.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * d.life, 0, Math.PI * 2);
      ctx.fillStyle = liquidColorLight;
      ctx.globalAlpha = d.life * 0.8;
      ctx.fill();
    }

    ctx.restore();
    if (dragging || Math.abs(targetX - currentX) > 0.2 || Math.abs(velocity) > 0.2 || droplets.length > 0) {
      rafId = requestAnimationFrame(renderFrame);
    } else {
      rafId = null;
    }
  }

  function ensureAnim() {
    if (!rafId) rafId = requestAnimationFrame(renderFrame);
  }

  track.addEventListener('pointerdown', e => {
    e.stopPropagation();
    dragging = true;
    startX = e.clientX - currentX;
    lastHapticStage = 0;
    track.setPointerCapture(e.pointerId);
    ensureAnim();
  });

  track.addEventListener('pointermove', e => {
    if (!dragging) return;
    e.stopPropagation();
    const { h, thumbW, pad, maxTravel } = getMetrics();
    const nextX = Math.max(0, Math.min(maxTravel, e.clientX - startX));
    velocity = nextX - currentX;
    currentX = nextX;
    targetX = nextX;
    const r = currentX / maxTravel;

    if (Math.abs(velocity) > 2.2 && Math.random() < 0.45) {
      spawnDroplets(pad + thumbW * 0.5 + currentX, h, 1, false);
    }
    const stage = r > 0.72 ? 3 : r > 0.48 ? 2 : r > 0.24 ? 1 : 0;
    if (stage > lastHapticStage) { haptic('tick'); lastHapticStage = stage; }
    ensureAnim();
  });

  function finishDrag() {
    if (!dragging) return;
    dragging = false;
    const { h, thumbW, pad, maxTravel } = getMetrics();
    const r = currentX / maxTravel;
    if (r > 0.74) {
      targetX = maxTravel;
      spawnDroplets(pad + thumbW * 0.5 + maxTravel, h, 10, true);
      haptic('success');
      playWaterSound(true);
      ensureAnim();
      setTimeout(() => {
        if (opts.onComplete) opts.onComplete();
      }, 220);
    } else {
      targetX = 0;
      ensureAnim();
    }
  }

  track.addEventListener('pointerup', finishDrag);
  track.addEventListener('pointercancel', finishDrag);

  return {
    reset() {
      dragging = false;
      currentX = 0;
      targetX = 0;
      velocity = 0;
      ratio = 0;
      droplets = [];
      ensureAnim();
    },
    setColor(c, lightC) {
      liquidColor = c || '#2AA89B';
      liquidColorLight = lightC || c || '#5EEAD4';
      ensureAnim();
    }
  };
}

let heroCardSliders = [];

const ritualLiquidSlider = createLiquidSlider({
  trackId: 'swipeTrack',
  canvasId: 'ritualLiquidCanvas',
  thumbId: 'swipeThumb',
  labelId: 'ritualLiquidLabel',
  color: '#2AA89B',
  colorLight: '#67E8F9',
  onComplete: () => startPostApplyTimer()
});

/* Product-Specific 60 FPS Coded Canvas Animations (Zero Video Files) */
function loadRitualAnimation(shape) {
  if (window.RitualAnimator && window.RitualAnimator.start) {
    window.RitualAnimator.start(shape || 'pump');
  }
}

function stopRitualAnimation() {
  if (window.RitualAnimator && window.RitualAnimator.stop) {
    window.RitualAnimator.stop();
  }
}

let ritualPreviewMode = false;
let ritualPreviewDayNum = 1;

function openDayPreview(dayNum) {
  haptic('light');
  ritualPreviewMode = true;
  ritualPreviewDayNum = dayNum;
  const isPM = activePhase === 'PM';
  const valid = new Set(state.products.map(p => p.id));
  const ids = isPM
    ? (state.lastPM || []).filter(id => valid.has(id))
    : (state.lastAM || []).filter(id => valid.has(id));
  ritualQueue = (ids.length ? ids : state.products.map(p => p.id))
    .map(id => state.products.find(p => p.id === id))
    .filter(Boolean);
  ritualIdx = 0;
  ritualCompletedIds = [];
  ritualSkippedIds = [];
  const rScreen = document.getElementById('ritualScreen');
  if (rScreen) {
    rScreen.classList.add('preview-mode', 'open');
  }
  renderRitualStep();
}

function selectPreviewStep(idx) {
  if (!ritualPreviewMode) return;
  if (idx < 0 || idx >= ritualQueue.length) return;
  haptic('light');
  ritualIdx = idx;
  renderRitualStep();
}

function launchSelectedRitual() {
  if (!selectedOrder.length) { showToast('Select Products', 'Tap at least one vessel first.'); return; }
  ritualPreviewMode = false;
  ritualQueue = selectedOrder.map(id => state.products.find(p => p.id === id)).filter(Boolean);
  ritualIdx = 0;
  ritualCompletedIds = [];
  ritualSkippedIds = [];
  postRitualPhotoUrl = '';
  closeSelector();
  const rScreen = document.getElementById('ritualScreen');
  if (rScreen) {
    rScreen.classList.remove('preview-mode');
    rScreen.classList.add('open');
  }
  renderRitualStep();
}

function renderStepsStrip() {
  const wrap = document.getElementById('stepsStripWrap');
  wrap.innerHTML = ritualQueue.map((p, i) => `
    <div class="step-strip-pill ${i === ritualIdx ? 'active' : ''} ${ritualPreviewMode ? 'preview-clickable' : ''}" id="stepPill_${i}" ${ritualPreviewMode ? `onclick="selectPreviewStep(${i})"` : ''}>
      <div class="step-strip-num">Step ${i + 1}</div>
      <div class="step-strip-name">${p.name}</div>
    </div>
  `).join('');

  requestAnimationFrame(() => {
    const activeEl = document.getElementById('stepPill_' + ritualIdx);
    if (activeEl) {
      const targetLeft = activeEl.offsetLeft - (wrap.clientWidth / 2) + (activeEl.clientWidth / 2);
      wrap.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  });
}

function formatTimerMMSS(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function renderRitualStep() {
  stopRitualTimer();
  currentStepApplied = false;
  const p = ritualQueue[ritualIdx];
  if (!p) {
    openCompleteScreen();
    return;
  }

  document.getElementById('ritualStepBadge').textContent = `${activePhase === 'PM' ? 'Night' : 'Day'} • Step ${ritualIdx + 1} of ${ritualQueue.length}`;
  document.getElementById('ritualProdName').textContent = p.name;
  document.getElementById('ritualProdSub').textContent = p.sub;
  document.getElementById('ritualSkipBtn').style.visibility = 'visible';

  loadRitualAnimation(p.shape);

  ritualSecondsLeft = 60;
  const cdEl = document.getElementById('ritualCountdownNum');
  cdEl.textContent = formatTimerMMSS(60);
  cdEl.classList.remove('running');
  document.getElementById('ritualTimerFill').style.width = '0%';
  document.getElementById('absorbingLiquidProgress').style.width = '0%';

  const lockBar = document.getElementById('ritualPreviewLockBar');
  const lockTxt = document.getElementById('ritualPreviewLockText');
  if (ritualPreviewMode) {
    document.getElementById('swipeTrack').style.display = 'none';
    document.getElementById('ritualSkipBtn').style.visibility = 'hidden';
    document.getElementById('absorbingBar').classList.remove('active');
    if (lockBar) lockBar.style.display = 'flex';
    const currentDayNum = getDaysElapsed() + 1;
    if (lockTxt) {
      if (ritualPreviewDayNum === currentDayNum + 1) lockTxt.textContent = 'Come back tomorrow';
      else if (ritualPreviewDayNum > currentDayNum) lockTxt.textContent = `Come back on Day ${ritualPreviewDayNum}`;
      else lockTxt.textContent = `Day ${ritualPreviewDayNum} • View Only`;
    }
    if (window.RitualAnimator && window.RitualAnimator.setApplying) {
      window.RitualAnimator.setApplying(true);
    }
  } else {
    if (lockBar) lockBar.style.display = 'none';
    document.getElementById('swipeTrack').style.display = 'block';
    document.getElementById('absorbingBar').classList.remove('active');
    ritualLiquidSlider.setColor(p.color || '#2AA89B', '#99F6E4');
    ritualLiquidSlider.reset();
  }
  renderStepsStrip();
}

function startPostApplyTimer() {
  const p = ritualQueue[ritualIdx];
  if (!p || currentStepApplied) return;
  currentStepApplied = true;
  ritualCompletedIds.push(p.id);
  if (window.RitualAnimator && window.RitualAnimator.setApplying) window.RitualAnimator.setApplying(true);

  // Strict Absorption Mode: Hide swipe track & skip, show centered Absorbing pill
  document.getElementById('swipeTrack').style.display = 'none';
  document.getElementById('ritualSkipBtn').style.visibility = 'hidden';
  document.getElementById('absorbingBar').classList.add('active');

  const cdEl = document.getElementById('ritualCountdownNum');
  const statusEl = document.getElementById('absorbingStatusText');
  const pillFill = document.getElementById('absorbingLiquidProgress');
  cdEl.classList.add('running');
  ritualSecondsLeft = 60;
  statusEl.textContent = `Absorbing • ${formatTimerMMSS(ritualSecondsLeft)}`;
  pillFill.style.width = '0%';

  ritualTimerInterval = setInterval(() => {
    ritualSecondsLeft--;
    const clamped = Math.max(0, ritualSecondsLeft);
    const pct = ((60 - clamped) / 60) * 100;
    cdEl.textContent = formatTimerMMSS(clamped);
    document.getElementById('ritualTimerFill').style.width = `${pct}%`;
    pillFill.style.width = `${pct}%`;
    statusEl.textContent = `Absorbing • ${formatTimerMMSS(clamped)}`;
    if (ritualSecondsLeft <= 0) {
      stopRitualTimer();
      haptic('success');
      playWaterSound(true);
      ritualIdx++;
      renderRitualStep();
    }
  }, 1000);
}

function skipCurrentStep() {
  if (currentStepApplied) return;
  stopRitualTimer();
  const p = ritualQueue[ritualIdx];
  if (p) {
    ritualCompletedIds = ritualCompletedIds.filter(id => id !== p.id);
    ritualSkippedIds.push(p.id);
  }
  haptic('light');
  ritualIdx++;
  renderRitualStep();
}

function stopRitualTimer() {
  clearInterval(ritualTimerInterval);
  ritualTimerInterval = null;
}

function closeRitualLogger() {
  ritualPreviewMode = false;
  const rSc = document.getElementById('ritualScreen');
  if (rSc) rSc.classList.remove('preview-mode');
  stopRitualTimer();
  stopRitualAnimation();
  document.getElementById('ritualScreen').classList.remove('open');
}

/* Complete Screen + Post-Ritual Face Photo Capture */
function updatePostRitualPhotoCard() {
  const card = document.getElementById('postRitualPhotoCard');
  const thumb = document.getElementById('postRitualPhotoThumb');
  const title = document.getElementById('postRitualPhotoTitle');
  const sub = document.getElementById('postRitualPhotoSub');
  const btn = document.getElementById('postRitualPhotoBtn');
  if (!card || !thumb || !title || !sub || !btn) return;

  // Show photo option ONLY on current day AND ONLY on the first skincare logged today
  const todayKey = toDateKey(new Date());
  const targetDate = ritualTargetDateKey || todayKey;
  const isCurrentDay = (targetDate === todayKey);
  const alreadyLoggedToday = state.logs.some(l => l.date === todayKey);
  const shouldShowPhoto = isCurrentDay && !alreadyLoggedToday && ritualCompletedIds.length > 0;

  card.style.display = shouldShowPhoto ? 'flex' : 'none';
  if (!shouldShowPhoto) return;

  if (postRitualPhotoUrl) {
    thumb.innerHTML = `<img src="${postRitualPhotoUrl}" class="gch-saved-img" alt="Today's Glow" />`;
    title.textContent = 'Today\'s Glow Captured';
    sub.textContent = 'Saved to your Skin Mirror timeline.';
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg><span>Retake Photo</span>`;
    btn.classList.add('saved');
  } else {
    thumb.innerHTML = `<div class="gch-cam-ring"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></div>`;
    title.textContent = "Capture Today's Glow";
    sub.textContent = 'Save your once-a-day face check-in to track real skin progress over time.';
    btn.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg><span>Take Today's Photo</span>`;
    btn.classList.remove('saved');
  }
}

function openPostRitualCamera() {
  haptic('light');
  captureFromComplete = true;
  openCameraOverlay();
}

let streakWinTimer = null;

function dismissStreakWinStage() {
  if (streakWinTimer) {
    clearTimeout(streakWinTimer);
    streakWinTimer = null;
  }
  const stage = document.getElementById('streakWinStage');
  if (!stage || !stage.classList.contains('open')) return;
  stage.classList.add('fade-out');
  setTimeout(() => {
    stage.classList.remove('open', 'fade-out', 'night-mode', 'day-mode');
  }, 460);
}

function playFullScreenStreakCelebration(isPM, beforeVal, afterVal) {
  const stage = document.getElementById('streakWinStage');
  if (!stage) return;
  if (streakWinTimer) clearTimeout(streakWinTimer);

  stage.classList.remove('fade-out', 'night-mode', 'day-mode');
  stage.classList.add(isPM ? 'night-mode' : 'day-mode', 'open');

  const kicker = document.getElementById('swsPhaseKicker');
  const emblem = document.getElementById('swsEmblem');
  const nBefore = document.getElementById('swsNumBefore');
  const nAfter = document.getElementById('swsNumAfter');
  const track = document.getElementById('swsSlotTrack');
  const plus = document.getElementById('swsPlusChip');
  const title = document.getElementById('swsWinTitle');
  const sub = document.getElementById('swsWinSub');

  if (kicker) kicker.textContent = isPM ? 'NIGHT STREAK' : 'DAY STREAK';
  if (emblem) {
    emblem.innerHTML = isPM
      ? `<svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
      : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  }

  const didIncrement = afterVal > beforeVal;
  if (nBefore) nBefore.textContent = String(beforeVal);
  if (nAfter) nAfter.textContent = String(afterVal);
  if (track) {
    track.classList.remove('rolled');
    void track.offsetWidth;
  }
  if (plus) plus.classList.remove('pop');
  if (title) title.textContent = didIncrement ? (isPM ? 'Night Streak Up!' : 'Day Streak Up!') : (isPM ? 'Night Ritual Complete!' : 'Day Ritual Complete!');
  if (sub) sub.textContent = didIncrement ? `Goal: ${state.goalDays || 14} days • Keep the momentum` : 'Consistency builds radiant skin';

  // Floating celebration particles
  const spBox = document.getElementById('swsSparkles');
  if (spBox) {
    const cols = isPM ? ['#BAE6FD', '#93C5FD', '#E0F2FE', '#FFFFFF'] : ['#F59E0B', '#FBBF24', '#FDE68A', '#FFFFFF'];
    let sh = '';
    for (let i = 0; i < 22; i++) {
      const l = Math.round(6 + Math.random() * 88);
      const t = Math.round(8 + Math.random() * 76);
      const sz = Math.round(4 + Math.random() * 6);
      const dl = (Math.random() * 1.1).toFixed(2);
      sh += `<span class="sws-dot" style="left:${l}%;top:${t}%;width:${sz}px;height:${sz}px;background:${cols[i % cols.length]};animation-delay:${dl}s;"></span>`;
    }
    spBox.innerHTML = sh;
  }

  // Trigger the rolling number win animation at 750ms
  if (didIncrement) {
    setTimeout(() => {
      if (track) track.classList.add('rolled');
      if (plus) plus.classList.add('pop');
      haptic('success');
      playWaterSound(true);
    }, 780);
  }

  // Hold for ~3.4 seconds total, then transition smoothly into the main Complete screen
  streakWinTimer = setTimeout(() => {
    dismissStreakWinStage();
  }, 3400);
}

function openCompleteScreen() {
  stopRitualAnimation();
  document.getElementById('ritualScreen').classList.remove('open');
  const dayNum = getDaysElapsed() + 1;
  const isPM = (ritualTargetPhase || activePhase) === 'PM';
  const compEl = document.getElementById('completeScreen');
  if (compEl) {
    compEl.classList.toggle('night-mode', isPM);
    compEl.classList.toggle('day-mode', !isPM);
  }

  const congratsEl = document.getElementById('completeCongrats');
  if (congratsEl) congratsEl.textContent = isPM ? 'Night Repair Complete!' : 'Morning Glow Unlocked!';
  const bSub = document.getElementById('completeBannerSub');
  if (bSub) bSub.textContent = isPM ? 'Cool overnight cellular recovery locked in' : 'Warm daytime UV barrier & hydration sealed';

  const winBadge = document.getElementById('completeWinBadge');
  if (winBadge) {
    winBadge.innerHTML = isPM
      ? `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
      : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  }

  // Sky decor: subtle stars for Night, soft sunlit aura for Day
  const skyEl = document.getElementById('completeSkyDecor');
  if (skyEl) {
    if (isPM) {
      let stars = '';
      for (let i = 0; i < 16; i++) {
        const l = Math.round(6 + Math.random() * 88);
        const t = Math.round(8 + Math.random() * 75);
        const sz = (1.5 + Math.random() * 2.2).toFixed(1);
        const dl = (Math.random() * 2.2).toFixed(2);
        stars += `<span class="sky-star" style="left:${l}%;top:${t}%;width:${sz}px;height:${sz}px;animation-delay:${dl}s;"></span>`;
      }
      skyEl.innerHTML = `<div class="sky-moon-glow"></div>${stars}`;
    } else {
      skyEl.innerHTML = `<div class="sky-sun-glow"></div><div class="sky-sun-ring"></div>`;
    }
  }

  document.getElementById('completeDayLabel').textContent = `${isPM ? 'Night Ritual (PM)' : 'Day Ritual (AM)'} • Day ${dayNum}`;
  document.getElementById('completeStepsPill').textContent = `${ritualCompletedIds.length} of ${ritualQueue.length} Applied`;

  // Compute Day & Night streaks (before & after this ritual)
  const amBefore = computePhaseStreak('AM');
  const pmBefore = computePhaseStreak('PM');
  const targetPh = getDayPhases(ritualTargetDateKey || toDateKey(new Date()));
  const didComplete = ritualCompletedIds.length > 0;
  const amAfter = (didComplete && !isPM && !targetPh.am) ? (amBefore + 1) : amBefore;
  const pmAfter = (didComplete && isPM && !targetPh.pm) ? (pmBefore + 1) : pmBefore;

  const dMini = document.getElementById('completeDayStreakMini');
  const nMini = document.getElementById('completeNightStreakMini');
  if (dMini) dMini.textContent = String(amAfter);
  if (nMini) nMini.textContent = String(pmAfter);

  const overallAfter = Math.max(1, computeStreak() + (state.logs.some(l => l.date === toDateKey(new Date())) ? 0 : 1));
  document.getElementById('completeStreakPill').textContent = `${overallAfter} Day Streak`;

  const chipRow = document.getElementById('infusedChipRow');
  if (ritualCompletedIds.length) {
    chipRow.innerHTML = ritualCompletedIds.map((id, idx) => {
      const p = state.products.find(x => x.id === id);
      if (!p) return '';
      return `<div class="infused-step-item">
        <div class="infused-step-num">${idx + 1}</div>
        <div class="infused-step-meta">
          <div class="infused-step-name">${p.name}</div>
          <div class="infused-step-sub">${p.brand || p.sub || 'Applied'}</div>
        </div>
        <div class="infused-step-check">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </div>
      </div>`;
    }).join('');
  } else {
    chipRow.innerHTML = `<div style="font-size:13px;color:var(--ink-3);padding:8px 0;">All steps were skipped this session.</div>`;
  }

  updatePostRitualPhotoCard();
  compEl.classList.add('open');
  initCompleteCollapseScroll();
  spawnWinConfetti();
  haptic('success');
  playWaterSound(true);

  // Launch full-screen streak win celebration for 3.4s if steps were completed
  if (didComplete) {
    const bVal = isPM ? pmBefore : amBefore;
    const aVal = isPM ? pmAfter : amAfter;
    playFullScreenStreakCelebration(isPM, bVal, aVal);
  }
}

let completeScrollBound = false;
function initCompleteCollapseScroll() {
  const scrollArea = document.getElementById('completeScrollArea');
  const banner = document.getElementById('completeBanner');
  if (!scrollArea || !banner) return;
  scrollArea.scrollTop = 0;
  const maxH = Math.round(window.innerHeight * 0.46);
  const spacer = document.getElementById('completeScrollSpacer');
  if (spacer) spacer.style.height = (maxH - 12) + 'px';
  banner.style.height = maxH + 'px';
  banner.style.borderBottomLeftRadius = '50% 42px';
  banner.style.borderBottomRightRadius = '50% 42px';
  banner.style.setProperty('--collapse-p', '0');
  banner.classList.remove('is-compact');

  if (!completeScrollBound) {
    completeScrollBound = true;
    scrollArea.addEventListener('scroll', () => {
      const mH = Math.round(window.innerHeight * 0.46);
      const nH = Math.round(window.innerHeight * 0.25);
      const y = scrollArea.scrollTop;
      const nextH = Math.max(nH, mH - y);
      const progress = Math.min(1, Math.max(0, (mH - nextH) / Math.max(1, mH - nH)));
      banner.style.height = nextH + 'px';
      const curveY = Math.round(42 - progress * 20);
      banner.style.borderBottomLeftRadius = `50% ${curveY}px`;
      banner.style.borderBottomRightRadius = `50% ${curveY}px`;
      banner.style.setProperty('--collapse-p', progress.toFixed(3));
      banner.classList.toggle('is-compact', progress > 0.62);
    }, { passive: true });
  }
}

function spawnWinConfetti() {
  const box = document.getElementById('completeConfetti');
  if (!box) return;
  const isPM = (ritualTargetPhase || activePhase) === 'PM';
  const colors = isPM ? ['#BAE6FD', '#93C5FD', '#E0F2FE', '#FFFFFF'] : ['#F59E0B', '#FBBF24', '#FDE68A', '#FFFFFF'];
  let html = '';
  for (let i = 0; i < 16; i++) {
    const left = Math.round(8 + Math.random() * 84);
    const delay = (Math.random() * 0.45).toFixed(2);
    const dur = (1.6 + Math.random() * 1.1).toFixed(2);
    const size = Math.round(4 + Math.random() * 5);
    const col = colors[i % colors.length];
    html += `<span class="confetti-dot" style="left:${left}%;width:${size}px;height:${size}px;background:${col};animation-delay:${delay}s;animation-duration:${dur}s;"></span>`;
  }
  box.innerHTML = html;
}

function selectMood() {}

function finishAndCloseRitual() {
  if (ritualCompletedIds.length > 0) {
    lastUndoSnapshot = JSON.stringify(state);
    ritualCompletedIds.forEach(id => {
      const prod = state.products.find(x => x.id === id);
      if (prod) prod.count = Math.min(prod.target, prod.count + 1);
    });
    const loggedPhase = (ritualTargetPhase || activePhase) === 'PM' ? 'PM' : 'AM';
    const targetDate = ritualTargetDateKey || toDateKey(new Date());
    if (loggedPhase === 'AM') state.lastAM = [...ritualCompletedIds];
    else state.lastPM = [...ritualCompletedIds];

    const snapshots = ritualCompletedIds.map(id => {
      const pr = state.products.find(x => x.id === id);
      return pr ? { id: pr.id, name: pr.name, brand: pr.brand || pr.sub || 'Skincare', imageUrl: pr.imageUrl || '' } : null;
    }).filter(Boolean);

    const feelScore = 88;
    state.logs.push({
      id: 'log_' + Date.now(),
      date: targetDate,
      ts: Date.now(),
      productIds: [...ritualCompletedIds],
      productSnapshots: snapshots,
      feel: feelScore,
      period: loggedPhase
    });
    saveState();
    if (targetDate === toDateKey(new Date())) {
      if (window.AndroidBridge && window.AndroidBridge.markRitualPhaseLogged) {
        window.AndroidBridge.markRitualPhaseLogged(loggedPhase);
      } else if (window.AndroidBridge && window.AndroidBridge.markRitualLogged) {
        window.AndroidBridge.markRitualLogged();
      }
    }
    lastJustCompletedKey = targetDate + '_' + loggedPhase;
    showToast(
      loggedPhase === 'AM' ? 'Day Ritual Saved' : 'Night Ritual Saved',
      `${ritualCompletedIds.length} ${loggedPhase} steps infused today.`,
      true
    );
  }
  document.getElementById('completeScreen').classList.remove('open');
  renderHome(); renderShelf(); renderCalendar();
}

function undoLastRitual() {
  if (!lastUndoSnapshot) return;
  state = JSON.parse(lastUndoSnapshot);
  lastUndoSnapshot = null;
  saveState(); renderHome(); renderShelf(); renderCalendar();
  showToast('Undone', 'Last ritual reverted.');
}

/* =========================================================
   7. SETTINGS, PROFILE, SKIN TYPE & REMINDERS
   ========================================================= */
function renderSettings() {
  const displayName = state.profile.name || authState.name || 'Guest Account';
  const displayEmail = authState.signedIn ? authState.email : 'Sign in with Google to sync';
  const photo = state.profile.customPhoto || authState.photo;

  document.getElementById('settingsName').textContent = displayName;
  document.getElementById('settingsEmail').textContent = displayEmail;

  const avatarEl = document.getElementById('settingsAvatar');
  if (photo) avatarEl.innerHTML = `<img src="${photo}" alt="" />`;
  else avatarEl.textContent = (displayName[0] || 'L').toUpperCase();

  const syncBtn = document.getElementById('settingsSyncBtn');
  if (authState.signedIn) { syncBtn.textContent = 'Sync'; syncBtn.classList.remove('primary'); }
  else { syncBtn.textContent = 'Sign In'; syncBtn.classList.add('primary'); }

  document.getElementById('profValName').textContent = displayName === 'Guest Account' ? 'Set Name' : displayName;
  document.getElementById('profValAge').textContent = state.profile.age || 18;
  document.getElementById('profValGender').textContent = state.profile.gender || 'Male';
  document.getElementById('profValSkinType').textContent = state.profile.skinType || 'Oily';

  const myAv = document.getElementById('myProfileAvatarContent');
  if (photo) myAv.innerHTML = `<img src="${photo}" alt="" />`;
  else myAv.textContent = (displayName[0] || 'L').toUpperCase();
}

function handleSyncOrLogin() {
  haptic('medium');
  if (authState.signedIn) { saveState(true); showToast('Synced', 'Your progress is backed up to Google Cloud.'); }
  else if (window.AndroidBridge && window.AndroidBridge.startGoogleSignIn) window.AndroidBridge.startGoogleSignIn();
  else showToast('Android Feature', 'Google Sign-In works inside the installed APK.');
}

function openProfileScreen() { haptic('light'); renderSettings(); document.getElementById('profileScreen').classList.add('open'); }
function closeSubScreen(id) { haptic('light'); document.getElementById(id).classList.remove('open'); }

function handleProfilePicUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const minSide = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, 256, 256);
      state.profile.customPhoto = c.toDataURL('image/jpeg', 0.8);
      saveState(); renderSettings(); showToast('Photo Updated', 'Profile picture saved.');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function editProfileField(field) {
  haptic('light');
  if (field === 'name') {
    const cur = state.profile.name || authState.name || '';
    openSheet(`<div style="font-size:18px;font-weight:700;margin-bottom:12px;">Edit Name</div><input class="field-input" id="editNameInp" value="${cur.replace(/"/g,'&quot;')}" placeholder="Enter your name" /><button class="btn-primary" style="margin-top:16px;" onclick="state.profile.name=document.getElementById('editNameInp').value.trim();saveState();renderSettings();closeSheet();">Save Name</button>`);
  } else if (field === 'age') {
    openSheet(`<div style="font-size:18px;font-weight:700;margin-bottom:12px;">Edit Age</div><input class="field-input" id="editAgeInp" type="number" min="10" max="100" value="${state.profile.age || 18}" /><button class="btn-primary" style="margin-top:16px;" onclick="state.profile.age=Math.max(10,Math.min(100,Number(document.getElementById('editAgeInp').value)||18));saveState();renderSettings();closeSheet();">Save Age</button>`);
  } else {
    const opts = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];
    openSheet(`<div style="font-size:18px;font-weight:700;margin-bottom:12px;">Select Gender</div><div style="display:flex;flex-direction:column;gap:8px;">${opts.map(g => `<button class="btn-secondary" style="${state.profile.gender===g?'border-color:var(--teal);color:var(--teal);':''}" onclick="state.profile.gender='${g}';saveState();renderSettings();closeSheet();">${g}</button>`).join('')}</div>`);
  }
}

const SKIN_TYPES = [
  { key: 'Normal', desc: 'Neither oily nor dry', icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/></svg>` },
  { key: 'Oily', desc: 'Pores, acnes, shiny appearance', icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>` },
  { key: 'Dry', desc: 'Sensitive, tight and redness', icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 4v16M8 10v3a4 4 0 0 0 4 4M16 9v2a4 4 0 0 1-4 4M6 20h12"/></svg>` },
  { key: 'Combination', desc: 'Has oily and dry areas', icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="4" y1="20" x2="20" y2="4"/><circle cx="7.5" cy="7.5" r="2.5"/><path d="M16 14v5M13.5 17h5"/></svg>` },
  { key: 'Sensitive', desc: 'Irritated easily', icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="8" cy="10" r="2"/><circle cx="16" cy="14" r="2.5"/><circle cx="13" cy="7" r="1.2"/></svg>` }
];
let pendingSkinType = 'Oily';
function openSkinTypeScreen() { haptic('light'); pendingSkinType = state.profile.skinType || 'Oily'; renderSkinTypeList(); document.getElementById('skinTypeScreen').classList.add('open'); }
function renderSkinTypeList() {
  document.getElementById('skinTypeOptionsList').innerHTML = SKIN_TYPES.map(st => {
    const sel = st.key === pendingSkinType;
    return `<div class="skin-option-card ${sel ? 'selected' : ''}" onclick="pendingSkinType='${st.key}';haptic('light');renderSkinTypeList();"><div class="skin-icon-circle">${st.icon}</div><div style="flex:1;"><div class="skin-opt-name">${st.key}</div><div class="skin-opt-desc">${st.desc}</div></div><div class="skin-radio">${sel ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>` : ''}</div></div>`;
  }).join('');
}
function saveSkinTypeSelection() { state.profile.skinType = pendingSkinType; saveState(); haptic('success'); renderSettings(); closeSubScreen('skinTypeScreen'); }

function format12Hour(hhmm) {
  const [hStr, mStr] = (hhmm || '07:00').split(':');
  let h = Number(hStr); const ampm = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${mStr || '00'} ${ampm}`;
}
function openRemindersScreen() { haptic('light'); renderRemindersList(); document.getElementById('remindersScreen').classList.add('open'); }
function renderRemindersList() {
  document.getElementById('remindersList').innerHTML = state.reminders.map((r, idx) => `
    <div class="reminder-card">
      <div style="flex:1;min-width:0;">
        <div class="rem-time-row"><div class="rem-time">${format12Hour(r.time)}</div><button class="rem-edit-btn" onclick="editReminderTime(${idx})"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button></div>
        <div class="rem-msg">${r.message}</div>
      </div>
      <button class="toggle-switch ${r.enabled ? 'on' : ''}" onclick="toggleReminder(${idx})"></button>
    </div>
  `).join('');
}
function toggleReminder(idx) { state.reminders[idx].enabled = !state.reminders[idx].enabled; saveState(); syncNativeReminders(); haptic('light'); renderRemindersList(); }
function editReminderTime(idx) {
  const r = state.reminders[idx];
  openSheet(`<div style="font-size:18px;font-weight:700;margin-bottom:4px;">Edit Reminder Time</div><div style="font-size:13px;color:var(--ink-3);margin-bottom:16px;">${r.title}</div><input class="field-input" type="time" id="remTimeInp" value="${r.time}" /><button class="btn-primary" style="margin-top:16px;" onclick="saveReminderTime(${idx})">Save Time</button>`);
}
function saveReminderTime(idx) {
  const val = document.getElementById('remTimeInp').value;
  if (val) { state.reminders[idx].time = val; saveState(); syncNativeReminders(); renderRemindersList(); showToast('Reminder Updated', `Scheduled for ${format12Hour(val)}.`); }
  closeSheet();
}
function syncNativeReminders() { if (window.AndroidBridge && window.AndroidBridge.updateReminders) window.AndroidBridge.updateReminders(JSON.stringify(state.reminders)); }

let confirmCallback = null;
function openConfirmModal(title, msg, btnText, isDanger, onConfirm) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMsg').textContent = msg;
  const btn = document.getElementById('confirmActionBtn');
  btn.textContent = btnText; btn.className = isDanger ? 'btn-danger' : 'btn-primary';
  confirmCallback = onConfirm;
  btn.onclick = () => { closeConfirmModal(); if (confirmCallback) confirmCallback(); };
  document.getElementById('confirmModal').classList.add('open');
}
function closeConfirmModal() { document.getElementById('confirmModal').classList.remove('open'); }
function confirmResetProgress() {
  openConfirmModal('Reset Progress', 'This will delete all your progress till now. Are you sure you want to reset?', 'Confirm', true, () => {
    const p = { ...state.profile }, r = [...state.reminders];
    state = makeDefaultState(); state.profile = p; state.reminders = r;
    mountedMiniLiters = null; mountedLargeLiters = null;
    saveState(true);
    if (window.AndroidBridge && window.AndroidBridge.clearAllNativePhotos) window.AndroidBridge.clearAllNativePhotos();
    localStorage.removeItem('lumiere_web_photos');
    renderHome(); renderShelf(); renderCalendar(); loadNativePhotos();
    showToast('Progress Reset', 'Your app is fresh on your current account.');
  });
}
function promptLoginFirst(actionLabel) {
  openConfirmModal(
    'Sign In Required',
    `No account is signed in yet. Please sign in with Google first before you can ${actionLabel}.`,
    'Sign In',
    false,
    () => {
      if (window.AndroidBridge && window.AndroidBridge.startGoogleSignIn) {
        window.AndroidBridge.startGoogleSignIn();
      } else {
        showToast('Sign In', 'Google Sign-In is available in the installed Android app.');
      }
    }
  );
}

function confirmLogout() {
  if (!authState || !authState.signedIn) {
    promptLoginFirst('log out');
    return;
  }
  openConfirmModal('Log Out', 'It will log out of your current account. Are you sure you want to log out?', 'Confirm', false, () => {
    saveState(true);
    if (window.AndroidBridge && window.AndroidBridge.signOutGoogle) window.AndroidBridge.signOutGoogle();
    else { authState = { signedIn: false, name: '', email: '', photo: '' }; renderSettings(); showToast('Logged Out', 'Your progress is saved safely.'); }
  });
}
function confirmDeleteAccount() {
  if (!authState || !authState.signedIn) {
    promptLoginFirst('delete an account');
    return;
  }
  openConfirmModal('Delete Account', 'This will delete your progress permanently and remove your account. Are you sure you want to delete your account?', 'Confirm', true, () => {
    if (window.AndroidBridge && window.AndroidBridge.deleteGoogleAccount) window.AndroidBridge.deleteGoogleAccount();
    else window.onAccountDeleted();
  });
}
window.onAccountDeleted = function() {
  localStorage.removeItem(STORAGE_KEY); localStorage.removeItem('lumiere_v3_state'); localStorage.removeItem('lumiere_web_photos');
  authState = { signedIn: false, name: '', email: '', photo: '' }; state = makeDefaultState();
  mountedMiniLiters = null; mountedLargeLiters = null;
  renderHome(); renderShelf(); renderCalendar(); renderSettings(); loadNativePhotos();
  showToast('Account Deleted', 'Your account and progress have been permanently removed.');
};
window.onNativeAuthState = function(jsonStr) {
  try {
    authState = JSON.parse(jsonStr);
    if (authState.signedIn && !state.profile.name && authState.name) state.profile.name = authState.name;
    renderSettings();
    const ob = document.getElementById('onboardingOverlay');
    if (authState.signedIn && ob && ob.classList.contains('open') && obCurrentStep === 3) {
      nextOnboardingStep(4);
    }
  } catch (e) {}
};
window.onCloudStatePulled = function(cloudJson) {
  try {
    const parsed = JSON.parse(cloudJson);
    if (parsed && parsed.products) {
      const def = makeDefaultState();
      state = { ...def, ...parsed, water: { ...def.water, ...(parsed.water || {}) }, profile: { ...def.profile, ...(parsed.profile || {}) }, reminders: Array.isArray(parsed.reminders) && parsed.reminders.length === 4 ? parsed.reminders : def.reminders };
      mountedMiniLiters = null; mountedLargeLiters = null;
      saveState(false); syncNativeReminders();
      renderHome(); renderShelf(); renderCalendar(); renderSettings();
      showToast('Cloud Restored', 'Your progress was synced from Google.');
    }
  } catch (e) {}
};

/* =========================================================
   8. SHELF, HISTORY & MIRROR
   ========================================================= */
function buildBottleSVG(prod, uid, overridePct = null) {
  const pct = overridePct !== null ? overridePct : Math.min(1, Math.max(0, (Math.max(0, prod.target - prod.count)) / Math.max(1, prod.target)));
  const color = prod.color || '#60A5FA', shape = prod.shape || 'dropper';
  let bodyY = 48, bodyH = 112, bodyX = 28, bodyW = 64, rx = 16, capMarkup = '', pipetteMarkup = '';
  if (shape === 'dropper') {
    bodyY = 52; bodyH = 108; bodyX = 28; bodyW = 64; rx = 18;
    capMarkup = `<rect x="46" y="14" width="28" height="22" rx="12" fill="#1E293B" /><rect x="41" y="34" width="38" height="14" rx="3" fill="#CBD5E1" />`;
    pipetteMarkup = `<rect x="57.5" y="54" width="5" height="84" rx="2.5" fill="rgba(15,23,42,0.1)" />`;
  } else if (shape === 'pump') {
    bodyY = 46; bodyH = 114; bodyX = 29; bodyW = 62; rx = 15;
    capMarkup = `<rect x="54" y="21" width="12" height="14" fill="#1E293B" /><rect x="52" y="17" width="32" height="8" rx="4" fill="#1E293B" /><rect x="43" y="34" width="34" height="12" rx="4" fill="#CBD5E1" />`;
  } else if (shape === 'jar') {
    bodyY = 66; bodyH = 92; bodyX = 16; bodyW = 88; rx = 20;
    capMarkup = `<rect x="20" y="42" width="80" height="20" rx="8" fill="#1E293B" /><rect x="20" y="59" width="80" height="4" fill="#CBD5E1" />`;
  } else {
    bodyY = 44; bodyH = 116; bodyX = 31; bodyW = 58; rx = 14;
    capMarkup = `<rect x="42" y="24" width="36" height="18" rx="6" fill="#1E293B" /><rect x="45" y="40" width="30" height="4" fill="#CBD5E1" />`;
  }
  const yOffset = (bodyH - 6) * (1 - pct), baseTop = bodyY + 3;
  const wavePath = `M -60 0 Q -30 -5 0 0 T 60 0 T 120 0 T 180 0 T 240 0 T 300 0 L 300 180 L -60 180 Z`;
  return `
  <svg viewBox="0 0 120 176" width="100%" height="100%">
    <defs><clipPath id="vClip_${uid}"><rect x="${bodyX+2}" y="${bodyY+2}" width="${bodyW-4}" height="${bodyH-4}" rx="${rx-2}" /></clipPath></defs>
    <ellipse cx="60" cy="${bodyY + bodyH + 5}" rx="${bodyW * 0.52}" ry="7" fill="rgba(15,23,42,0.06)" />
    ${capMarkup}
    <rect x="${bodyX}" y="${bodyY}" width="${bodyW}" height="${bodyH}" rx="${rx}" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.8" />
    ${pipetteMarkup}
    <g clip-path="url(#vClip_${uid})">
      <g class="water-fill-group" style="transform: translateY(${(baseTop + yOffset).toFixed(1)}px);">
        <g class="wave-loop-2" opacity="0.45"><path d="${wavePath}" fill="${color}" /></g>
        <g class="wave-loop-1"><path d="${wavePath}" fill="${color}" opacity="0.85" /></g>
      </g>
    </g>
    <rect x="${bodyX+6}" y="${bodyY+10}" width="5" height="${bodyH-24}" rx="2.5" fill="rgba(255,255,255,0.65)" />
    <rect x="${bodyX}" y="${bodyY}" width="${bodyW}" height="${bodyH}" rx="${rx}" fill="none" stroke="rgba(15,23,42,0.12)" stroke-width="1.4" />
  </svg>`;
}

function formatShortEstDate(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(0, daysAhead));
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function renderProductThumb(p, uid) {
  if (p && p.imageUrl) {
    return `<img src="${p.imageUrl}" class="shelf-real-img" alt="${(p.name || '').replace(/"/g, '')}" loading="lazy" />`;
  }
  return buildBottleSVG(p, uid);
}

function renderShelf() {
  const hasProducts = state.products && state.products.length > 0;
  const emptyEl = document.getElementById('shelfEmptyState');
  const topAddBtn = document.getElementById('shelfTopAddBtn');
  const gridEl = document.getElementById('shelfGrid');
  const subEl = document.getElementById('shelfCountSub');

  if (emptyEl) emptyEl.style.display = hasProducts ? 'none' : 'flex';
  if (topAddBtn) topAddBtn.style.display = hasProducts ? 'inline-flex' : 'none';
  if (subEl) subEl.textContent = hasProducts ? `${state.products.length} product${state.products.length === 1 ? '' : 's'} on your shelf` : 'Your skincare collection';

  if (gridEl) {
    gridEl.style.display = hasProducts ? 'flex' : 'none';
    gridEl.innerHTML = state.products.map(p => {
      const usesLeft = Math.max(0, p.target - p.count);
      const isEmpty = usesLeft === 0;
      const pctLeft = Math.round((usesLeft / Math.max(1, p.target)) * 100);
      const estLabel = isEmpty ? 'Finished' : `Est. ${formatShortEstDate(usesLeft)}`;
      const useText = p.category
        ? `${p.brand ? p.brand + ' • ' : ''}${p.category.replace(/^./, c => c.toUpperCase())}`
        : (p.sub || 'Daily Skincare');
      return `
        <div class="shelf-row-card"
             onclick="handleShelfCardClick('${p.id}')"
             onpointerdown="startShelfLongPress('active','${p.id}')"
             onpointerup="cancelShelfLongPress()"
             onpointerleave="cancelShelfLongPress()"
             onpointercancel="cancelShelfLongPress()"
             oncontextmenu="event.preventDefault();openShelfLongPressMenu('active','${p.id}')">
          <div class="shelf-row-img-box">
            ${renderProductThumb(p, 'sh_' + p.id)}
          </div>
          <div class="shelf-row-info">
            <div class="shelf-row-name">${p.name}</div>
            <div class="shelf-row-use">${useText}</div>
            <div class="shelf-row-bar"><div class="shelf-row-bar-fill" style="width:${pctLeft}%;"></div></div>
            <div class="shelf-row-meta">
              <span class="shelf-row-uses ${isEmpty ? 'empty' : ''}">${isEmpty ? '0 uses left' : `${usesLeft} uses left`}</span>
              <span class="shelf-row-est">${estLabel}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  const vKicker = document.getElementById('vaultSectionKicker');
  const vGrid = document.getElementById('vaultGrid');
  const hasVault = state.vault && state.vault.length > 0;
  if (vKicker) vKicker.style.display = hasVault ? 'block' : 'none';
  if (vGrid) {
    vGrid.style.display = hasVault ? 'flex' : 'none';
    vGrid.innerHTML = hasVault ? state.vault.map((v, i) => `
      <div class="shelf-row-card finished"
           onpointerdown="startShelfLongPress('vault','${i}')"
           onpointerup="cancelShelfLongPress()"
           onpointerleave="cancelShelfLongPress()"
           onpointercancel="cancelShelfLongPress()"
           oncontextmenu="event.preventDefault();openShelfLongPressMenu('vault','${i}')">
        <div class="shelf-row-img-box">${renderProductThumb({ ...v, count: v.target }, 'vt_' + i)}</div>
        <div class="shelf-row-info">
          <div class="shelf-row-name">${v.name}</div>
          <div class="shelf-row-use">${v.brand || v.sub || 'Skincare'}</div>
          <div class="shelf-row-meta">
            <span class="shelf-row-uses">Finished</span>
            <span class="shelf-row-est">${v.completedOn || ''}</span>
          </div>
        </div>
      </div>
    `).join('') : '';
  }
}

function openInspector(id) {
  const p = state.products.find(x => x.id === id); if (!p) return;
  const usesLeft = Math.max(0, p.target - p.count);
  const isFull = usesLeft === 0;
  const estStr = isFull ? 'Finished' : `Est. ${formatShortEstDate(usesLeft)}`;
  openSheet(`
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px;">
      <div class="insp-real-thumb">${renderProductThumb(p, 'in_' + p.id)}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:17px;font-weight:700;line-height:1.25;">${p.name}</div>
        <div style="font-size:12.5px;color:var(--ink-3);margin-top:3px;">${p.brand || p.sub || 'Skincare'}</div>
        <div style="font-size:13px;font-weight:700;color:var(--teal);margin-top:8px;">${usesLeft} uses left • ${estStr}</div>
      </div>
    </div>
    ${p.description ? `<div style="font-size:12.5px;color:var(--ink-2);line-height:1.5;margin-bottom:16px;">${p.description}</div>` : ''}
    ${isFull ? `<button class="btn-primary" style="margin-bottom:8px;" onclick="graduateToVault('${p.id}')">Move to Finished</button>` : ''}
    <div style="display:flex;gap:8px;">
      <button class="btn-secondary" style="color:var(--red);" onclick="state.products=state.products.filter(x=>x.id!=='${p.id}');saveState();closeSheet();renderShelf();renderHome();">Remove</button>
      <button class="btn-secondary" onclick="closeSheet()">Done</button>
    </div>
  `);
}
function graduateToVault(id) {
  const p = state.products.find(x => x.id === id); if (!p) return;
  state.vault.unshift({ ...p, completedOn: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) });
  p.count = 0; saveState(); closeSheet(); renderShelf(); showToast('Sealed in Vault', `${p.name} graduated to your Crystal Vault.`);
}
const SWATCHES = ['#60A5FA', '#FBBF24', '#94A3B8', '#FB923C', '#F472B6', '#34D399', '#A78BFA', '#F87171'];
let craftColor = SWATCHES[0];
let craftShape = 'dropper';
function openCraftSheet() {
  haptic('light');
  craftShape = 'dropper';
  const nEl = document.getElementById('craftNameInp');
  const sEl = document.getElementById('craftSubInp');
  const tEl = document.getElementById('craftTargetInp');
  if (nEl) nEl.value = '';
  if (sEl) sEl.value = '';
  if (tEl) tEl.value = '30';
  selectCraftShape('dropper');
  renderCraftSwatches();
  document.getElementById('craftVesselScreen').classList.add('open');
}
function closeCraftScreen() {
  document.getElementById('craftVesselScreen').classList.remove('open');
}
function selectCraftShape(shape) {
  craftShape = shape;
  haptic('light');
  document.querySelectorAll('#craftShapeGrid .craft-shape-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shape === shape);
  });
  updateCraftPreview();
}
function renderCraftSwatches() {
  const el = document.getElementById('craftSwatches');
  if (el) el.innerHTML = SWATCHES.map(c => `<div class="swatch ${c === craftColor ? 'active' : ''}" style="background:${c};" onclick="craftColor='${c}';renderCraftSwatches();updateCraftPreview();"></div>`).join('');
}
function updateCraftPreview() {
  const preview = document.getElementById('craftBottlePreview');
  const glow = document.getElementById('craftPreviewGlow');
  const cap = document.getElementById('craftPreviewCaption');
  const name = (document.getElementById('craftNameInp')?.value || '').trim();
  if (preview) {
    preview.innerHTML = buildBottleSVG({ id: 'preview', shape: craftShape, color: craftColor, count: 15, target: 30 }, 'craft_live', 0.5);
  }
  if (glow) glow.style.background = `radial-gradient(circle, ${craftColor}44 0%, transparent 70%)`;
  const usesVal = Math.max(5, Number(document.getElementById('craftTargetInp')?.value) || 30);
  if (cap) cap.textContent = `${usesVal} uses • 50% Preview`;
}
function saveCraftedVessel() {
  const name = (document.getElementById('craftNameInp').value || '').trim();
  if (!name) { showToast('Name Required', 'Enter a product name first.'); return; }
  state.products.push({
    id: 'p_' + Date.now(),
    name,
    sub: (document.getElementById('craftSubInp').value || '').trim() || 'Daily Skincare',
    shape: craftShape,
    color: craftColor,
    count: 0,
    target: Math.max(5, Number(document.getElementById('craftTargetInp').value) || 30),
    essential: false
  });
  saveState();
  closeCraftScreen();
  renderShelf();
  renderHome();
  showToast('Vessel Added', `${name} placed on your shelf.`);
}

let calYear = new Date().getFullYear(), calMonth = new Date().getMonth();
function getDayStatus(dateKey) {
  const ph = getDayPhases(dateKey);
  if (ph.both) return 'green';
  if (ph.any) return 'yellow';
  const todayKey = toDateKey(new Date());
  if (dateKey < todayKey && dateKey >= (state.createdDate || todayKey)) return 'red';
  return 'neutral';
}
function computeStreak() {
  let s = 0; const d = new Date();
  for (let i = 0; i < 365; i++) {
    if (state.logs.some(l => l.date === toDateKey(d))) s++; else if (i > 0) break;
    d.setDate(d.getDate() - 1);
  }
  return s;
}
function changeCalMonth(delta) { calMonth += delta; if (calMonth < 0) { calMonth = 11; calYear--; } if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(); }
function renderCalendar() {
  const mNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  document.getElementById('calMonthTitle').textContent = `${mNames[calMonth]} ${calYear}`;
  const first = new Date(calYear, calMonth, 1), offset = (first.getDay() + 6) % 7, days = new Date(calYear, calMonth + 1, 0).getDate(), todayKey = toDateKey(new Date());
  let html = '', full = 0, active = 0, tracked = 0;
  for (let i = 0; i < offset; i++) html += `<div class="cal-tile empty"></div>`;
  for (let d = 1; d <= days; d++) {
    const key = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const st = getDayStatus(key);
    if (st === 'green') { full++; active++; tracked++; } else if (st === 'yellow') { active++; tracked++; } else if (st === 'red') tracked++;
    html += `<div class="cal-tile ${st !== 'neutral' ? 'status-' + st : ''} ${key === todayKey ? 'today' : ''}" onclick="openDaySheet('${key}')">${d}</div>`;
  }
  document.getElementById('calGrid').innerHTML = html;
  document.getElementById('statFullDays').textContent = full;
  document.getElementById('statConsistency').textContent = tracked ? Math.round((active / tracked) * 100) + '%' : '100%';
  document.getElementById('statStreak').textContent = computeStreak() + 'd';
  const hd = document.getElementById('histDayStreakVal');
  const hn = document.getElementById('histNightStreakVal');
  if (hd) hd.textContent = computePhaseStreak('AM') + 'd';
  if (hn) hn.textContent = computePhaseStreak('PM') + 'd';
  renderWrittenHistory();
}

function getWeekStartSunday(dateObj) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function renderWrittenHistory() {
  const container = document.getElementById('historyWeeklyList');
  if (!container) return;
  if (!state.logs || !state.logs.length) {
    container.innerHTML = `<div class="card" style="text-align:center;color:var(--ink-3);font-size:13px;padding:24px 16px;">Complete your first Day or Night ritual to build your weekly history.</div>`;
    return;
  }

  const startBase = new Date((state.createdDate || toDateKey(new Date())) + 'T00:00:00');
  const waterGoalMl = Math.round((state.water?.goalLiters || 2) * 1000);

  // Group logs by week (Sunday -> Saturday)
  const weeksMap = new Map();
  const sortedLogs = [...state.logs].sort((a, b) => (b.ts || 0) - (a.ts || 0));

  sortedLogs.forEach(log => {
    if (!log.date) return;
    const d = new Date(log.date + 'T12:00:00');
    const ws = getWeekStartSunday(d);
    const we = new Date(ws);
    we.setDate(ws.getDate() + 6);
    const wKey = toDateKey(ws);
    if (!weeksMap.has(wKey)) {
      weeksMap.set(wKey, { ws, we, byDate: new Map(), count: 0 });
    }
    const wk = weeksMap.get(wKey);
    wk.count++;
    if (!wk.byDate.has(log.date)) wk.byDate.set(log.date, []);
    wk.byDate.get(log.date).push(log);
  });

  const sortedWeeks = [...weeksMap.values()].sort((a, b) => b.ws - a.ws);
  const fmtShort = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  container.innerHTML = sortedWeeks.map(wk => {
    const rangeTitle = `${fmtShort(wk.ws)} – ${fmtShort(wk.we)}`;
    const dateKeys = [...wk.byDate.keys()].sort((a, b) => b.localeCompare(a));

    const daysHtml = dateKeys.map((dateKey, dIdx) => {
      const logs = wk.byDate.get(dateKey);
      const dObj = new Date(dateKey + 'T12:00:00');
      const dayNum = Math.max(1, Math.floor((new Date(dateKey + 'T00:00:00') - startBase) / 86400000) + 1);
      const waterMl = (state.water && state.water.daily && state.water.daily[dateKey]) ? state.water.daily[dateKey] : 0;

      const entriesHtml = logs.map(log => {
        const period = getLogPeriod(log);
        const isPM = period === 'PM';
        const timeStr = log.ts
          ? new Date(log.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
          : (isPM ? '8:00 PM' : '8:00 AM');
        const stepCount = (log.productIds || []).length;
        return `
          <div class="hw-entry clickable" onclick="openRitualLogDetail('${log.id}')">
            <div class="hw-thumb ${isPM ? 'pm' : 'am'}">
              ${isPM
                ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
                : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`}
            </div>
            <div class="hw-info">
              <div class="hw-date-row">
                <span>${fmtShort(dObj)}, ${timeStr}</span>
                <span class="hw-phase-pill ${isPM ? 'pm' : 'am'}">${isPM ? '☾ Night' : '☀ Day'}</span>
              </div>
              <div class="hw-title">${isPM ? `Night ${dayNum} • Evening Ritual` : `Day ${dayNum} • Morning Ritual`}</div>
              <div class="hw-meta-row">
                <span>✦ ${stepCount} steps</span>
                <span>💧 ${waterMl} / ${waterGoalMl} ml</span>
              </div>
            </div>
          </div>
        `;
      }).join('');

      return `<div class="hw-date-group ${dIdx > 0 ? 'has-divider' : ''}">${entriesHtml}</div>`;
    }).join('');

    return `
      <div class="hw-week-card">
        <div class="hw-week-head">
          <div class="hw-week-range">${rangeTitle}</div>
          <div class="hw-week-sub">${wk.count} ritual${wk.count === 1 ? '' : 's'} • ${dateKeys.length} active day${dateKeys.length === 1 ? '' : 's'}</div>
        </div>
        <div class="hw-week-body">${daysHtml}</div>
      </div>
    `;
  }).join('');
}
function openDaySheet(dateKey) {
  const ph = getDayPhases(dateKey);
  const amBadge = ph.am
    ? `<span style="padding:4px 10px;border-radius:999px;background:#DCFCE7;color:#15803D;font-size:12px;font-weight:700;">Day (AM) ✓</span>`
    : `<span style="padding:4px 10px;border-radius:999px;background:#F1F5F9;color:#64748B;font-size:12px;font-weight:700;">Day (AM) —</span>`;
  const pmBadge = ph.pm
    ? `<span style="padding:4px 10px;border-radius:999px;background:#E0F2FE;color:#0369A1;font-size:12px;font-weight:700;">Night (PM) ✓</span>`
    : `<span style="padding:4px 10px;border-radius:999px;background:#F1F5F9;color:#64748B;font-size:12px;font-weight:700;">Night (PM) —</span>`;
  const heading = ph.both ? 'Day & Night Logged' : ph.any ? '1 of 2 Phases Logged' : 'Log or Backdate Day';
  openSheet(`
    <div style="font-size:12px;font-weight:700;color:var(--ink-3);">${dateKey}</div>
    <div style="font-size:20px;font-weight:700;margin:4px 0 12px;">${heading}</div>
    <div style="display:flex;gap:8px;margin-bottom:16px;">${amBadge}${pmBadge}</div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${!ph.both ? `<button class="btn-primary" onclick="backdateDay('${dateKey}','both')">Log Both Day &amp; Night (Green)</button>` : ''}
      ${!ph.am ? `<button class="btn-secondary" onclick="backdateDay('${dateKey}','AM')">Log Day Routine (AM)</button>` : ''}
      ${!ph.pm ? `<button class="btn-secondary" onclick="backdateDay('${dateKey}','PM')">Log Night Routine (PM)</button>` : ''}
      ${ph.any ? `<button class="btn-secondary" style="color:var(--red);" onclick="state.logs=state.logs.filter(l=>l.date!=='${dateKey}');saveState();closeSheet();renderCalendar();renderHome();">Clear Day</button>` : ''}
    </div>
  `);
}
function backdateDay(dateKey, mode) {
  const valid = new Set(state.products.map(p => p.id));
  const amIds = (state.lastAM || []).filter(id => valid.has(id));
  const pmIds = (state.lastPM || []).filter(id => valid.has(id));
  const fallbackAll = state.products.map(p => p.id);
  const ph = getDayPhases(dateKey);
  if ((mode === 'AM' || mode === 'both') && !ph.am) {
    state.logs.push({ id: 'bd_am_' + Date.now(), date: dateKey, ts: Date.now(), productIds: amIds.length ? amIds : fallbackAll, feel: 80, period: 'AM' });
  }
  if ((mode === 'PM' || mode === 'both') && !ph.pm) {
    state.logs.push({ id: 'bd_pm_' + (Date.now() + 1), date: dateKey, ts: Date.now(), productIds: pmIds.length ? pmIds : fallbackAll, feel: 85, period: 'PM' });
  }
  saveState(); closeSheet(); renderCalendar(); renderHome();
}

let mirrorPhotos = [], cameraStream = null, ghostOn = false, reelTimer = null;
function loadNativePhotos() {
  if (window.AndroidBridge && window.AndroidBridge.listNativePhotos) { try { mirrorPhotos = JSON.parse(window.AndroidBridge.listNativePhotos()); } catch (e) { mirrorPhotos = []; } }
  else { try { mirrorPhotos = JSON.parse(localStorage.getItem('lumiere_web_photos') || '[]'); } catch (e) { mirrorPhotos = []; } }
  document.getElementById('photoCountSub').textContent = `${mirrorPhotos.length} saved photo${mirrorPhotos.length === 1 ? '' : 's'}`;
  document.getElementById('mirrorEmptyState').style.display = mirrorPhotos.length ? 'none' : 'block';
  document.getElementById('mirrorGalleryGrid').innerHTML = mirrorPhotos.map((p, i) => `<div class="mirror-photo-card" onclick="inspectMirrorPhoto(${i})"><img src="${p.url}" alt="" /><div class="mirror-photo-date">Day ${i+1} • ${p.label}</div></div>`).join('');
  const mTitle = document.getElementById('mirrorStudioTitle');
  const mSub = document.getElementById('mirrorStudioSub');
  if (mTitle) mTitle.textContent = mirrorPhotos.length ? `${mirrorPhotos.length} Check-In${mirrorPhotos.length === 1 ? '' : 's'} Saved` : 'Track Your Glow';
  if (mSub) mSub.textContent = mirrorPhotos.length >= 2 ? 'Drag the Before & After slider below to compare progress.' : 'Capture daily face photos to unlock visual comparison.';
  renderMirrorCompare();
}
function inspectMirrorPhoto(i) {
  const p = mirrorPhotos[i]; if (!p) return;
  openSheet(`<div style="font-size:15px;font-weight:700;margin-bottom:12px;">Day ${i+1} • ${p.label}</div><img src="${p.url}" style="width:100%;max-height:50vh;object-fit:cover;border-radius:16px;margin-bottom:16px;" /><div style="display:flex;gap:8px;"><button class="btn-secondary" style="color:var(--red);" onclick="deletePhoto('${p.id}')">Delete</button><button class="btn-secondary" onclick="closeSheet()">Close</button></div>`);
}
function deletePhoto(id) {
  if (window.AndroidBridge && window.AndroidBridge.deleteNativePhoto) window.AndroidBridge.deleteNativePhoto(id);
  else { mirrorPhotos = mirrorPhotos.filter(p => p.id !== id); localStorage.setItem('lumiere_web_photos', JSON.stringify(mirrorPhotos)); }
  closeSheet(); loadNativePhotos();
}
async function openCameraOverlay() {
  document.getElementById('cameraOverlay').classList.add('open');
  if (window.AndroidBridge && window.AndroidBridge.requestCameraPermission) window.AndroidBridge.requestCameraPermission();
  try { cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false }); document.getElementById('cameraVideo').srcObject = cameraStream; }
  catch (e) { showToast('Camera Access', 'Allow camera permission or import from gallery.'); }
}
function closeCameraOverlay() { captureFromComplete = false; if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; } document.getElementById('cameraOverlay').classList.remove('open'); }
function toggleGhostOverlay() {
  ghostOn = !ghostOn; const img = document.getElementById('ghostOverlayImg'), btn = document.getElementById('ghostToggleBtn');
  if (ghostOn && mirrorPhotos.length) { img.src = mirrorPhotos[0].url; img.style.display = 'block'; btn.textContent = 'Ghost: ON'; }
  else { img.style.display = 'none'; btn.textContent = 'Ghost: OFF'; }
}
function savePhotoDataUrl(url) {
  let savedUrl = url;
  if (window.AndroidBridge && window.AndroidBridge.saveNativePhoto) {
    const nativeUrl = window.AndroidBridge.saveNativePhoto(url);
    if (nativeUrl) savedUrl = nativeUrl;
  } else {
    mirrorPhotos.push({ id: 'ph_' + Date.now(), ts: Date.now(), label: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), url });
    localStorage.setItem('lumiere_web_photos', JSON.stringify(mirrorPhotos));
  }
  const fromComplete = captureFromComplete;
  captureFromComplete = false;
  closeCameraOverlay();
  loadNativePhotos();
  if (fromComplete) {
    postRitualPhotoUrl = savedUrl;
    updatePostRitualPhotoCard();
  }
  showToast('Photo Saved', 'Saved to your Skin Mirror vault.');
}
function captureMirrorPhoto() {
  const v = document.getElementById('cameraVideo'); if (!v.videoWidth) return;
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  const ctx = c.getContext('2d'); ctx.translate(c.width, 0); ctx.scale(-1, 1); ctx.drawImage(v, 0, 0);
  savePhotoDataUrl(c.toDataURL('image/jpeg', 0.86));
}
function handleFallbackFile(e) { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = ev => savePhotoDataUrl(ev.target.result); r.readAsDataURL(f); }
function openCompareOverlay() {
  if (mirrorPhotos.length < 2) { showToast('Need 2 Photos', 'Capture at least 2 photos to compare.'); return; }
  const opts = mirrorPhotos.map((p, i) => `<option value="${i}">Day ${i+1} (${p.label})</option>`).join('');
  const sL = document.getElementById('selectLeftPhoto'), sR = document.getElementById('selectRightPhoto');
  sL.innerHTML = opts; sR.innerHTML = opts; sL.value = '0'; sR.value = String(mirrorPhotos.length - 1);
  resetCompareZoom(); document.getElementById('compareOverlay').classList.add('open'); setTimeout(renderCompare, 50);
}
function closeCompareOverlay() { document.getElementById('compareOverlay').classList.remove('open'); }
function renderCompare() {
  const l = Number(document.getElementById('selectLeftPhoto').value || 0), r = Number(document.getElementById('selectRightPhoto').value || mirrorPhotos.length - 1);
  const vp = document.getElementById('splitViewport');
  document.getElementById('compareLeftImg').src = mirrorPhotos[l].url; document.getElementById('compareLeftImg').style.width = vp.clientWidth + 'px';
  document.getElementById('compareRightImg').src = mirrorPhotos[r].url;
  document.getElementById('leftDateBadge').textContent = `DAY ${l+1}`; document.getElementById('rightDateBadge').textContent = `DAY ${r+1}`;
}
let compareZoom = 1, comparePanX = 0, comparePanY = 0;
const splitVp = document.getElementById('splitViewport');
let dragSplit = false, panCompare = false, panStartX = 0, panStartY = 0, panBaseX = 0, panBaseY = 0;
let pinchStartDist = 0, pinchStartZoom = 1;

function applyCompareTransform() {
  const maxPan = Math.max(0, (compareZoom - 1) * 140);
  comparePanX = Math.max(-maxPan, Math.min(maxPan, comparePanX));
  comparePanY = Math.max(-maxPan, Math.min(maxPan, comparePanY));
  const tf = `translate(${comparePanX.toFixed(1)}px, ${comparePanY.toFixed(1)}px) scale(${compareZoom.toFixed(2)})`;
  const lImg = document.getElementById('compareLeftImg');
  const rImg = document.getElementById('compareRightImg');
  if (lImg) lImg.style.transform = tf;
  if (rImg) rImg.style.transform = tf;
  const lbl = document.getElementById('compareZoomLabel');
  if (lbl) lbl.textContent = compareZoom.toFixed(1) + '×';
}

function adjustCompareZoom(delta) {
  haptic('light');
  compareZoom = Math.max(1, Math.min(3.5, Math.round((compareZoom + delta) * 10) / 10));
  if (compareZoom === 1) { comparePanX = 0; comparePanY = 0; }
  applyCompareTransform();
}

function resetCompareZoom() {
  haptic('light');
  compareZoom = 1; comparePanX = 0; comparePanY = 0;
  applyCompareTransform();
}

splitVp.addEventListener('touchstart', e => {
  if (e.touches.length === 2) {
    dragSplit = false; panCompare = false;
    pinchStartDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    pinchStartZoom = compareZoom;
  }
}, { passive: true });

splitVp.addEventListener('touchmove', e => {
  if (e.touches.length === 2 && pinchStartDist > 0) {
    e.preventDefault();
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    compareZoom = Math.max(1, Math.min(3.5, pinchStartZoom * (d / pinchStartDist)));
    if (compareZoom <= 1.02) { compareZoom = 1; comparePanX = 0; comparePanY = 0; }
    applyCompareTransform();
  }
}, { passive: false });

splitVp.addEventListener('pointerdown', e => {
  const onHandle = e.target && (e.target.id === 'splitHandle' || e.target.id === 'splitDivider' || e.target.closest('#splitDivider'));
  if (compareZoom > 1.05 && !onHandle) {
    panCompare = true;
    panStartX = e.clientX; panStartY = e.clientY;
    panBaseX = comparePanX; panBaseY = comparePanY;
  } else {
    dragSplit = true;
    updateSplit(e.clientX);
  }
});
splitVp.addEventListener('pointermove', e => {
  if (panCompare) {
    comparePanX = panBaseX + (e.clientX - panStartX);
    comparePanY = panBaseY + (e.clientY - panStartY);
    applyCompareTransform();
  } else if (dragSplit) {
    updateSplit(e.clientX);
  }
});
window.addEventListener('pointerup', () => { dragSplit = false; panCompare = false; pinchStartDist = 0; });
function updateSplit(cx) {
  const rect = splitVp.getBoundingClientRect();
  const pct = Math.max(6, Math.min(94, ((cx - rect.left) / rect.width) * 100));
  document.getElementById('splitTopLayer').style.width = pct + '%'; document.getElementById('splitDivider').style.left = pct + '%';
  document.getElementById('compareLeftImg').style.width = rect.width + 'px';
}
function openReelOverlay() {
  if (mirrorPhotos.length < 2) { showToast('Need 2 Photos', 'Capture at least 2 photos to play reel.'); return; }
  document.getElementById('reelOverlay').classList.add('open');
  let i = 0; const img = document.getElementById('reelImg'), t = document.getElementById('reelDateTitle');
  const step = () => { img.src = mirrorPhotos[i].url; t.textContent = `Day ${i+1} • ${mirrorPhotos[i].label}`; i = (i + 1) % mirrorPhotos.length; };
  step(); reelTimer = setInterval(step, 900);
}
function closeReelOverlay() { clearInterval(reelTimer); document.getElementById('reelOverlay').classList.remove('open'); }

/* =========================================================
   9. SHEET, NAVIGATION & BACK BUTTON
   ========================================================= */
function openSheet(html) { document.getElementById('sheetBody').innerHTML = html; document.getElementById('universalSheet').classList.add('open'); }
function closeSheet() { document.getElementById('universalSheet').classList.remove('open'); }

function switchTab(tab) {
  haptic('light');
  ['home', 'shelf', 'history', 'mirror', 'settings'].forEach(t => {
    document.getElementById('screen-' + t).classList.toggle('active', t === tab);
    document.getElementById('nav-' + t).classList.toggle('active', t === tab);
  });
  document.getElementById('mirrorActionBar').classList.toggle('visible', tab === 'mirror');
  if (tab === 'home') renderHome();
  if (tab === 'shelf') renderShelf();
  if (tab === 'history') renderCalendar();
  if (tab === 'mirror') loadNativePhotos();
  if (tab === 'settings') renderSettings();
}

window.handleAndroidBack = function() {
  if (document.getElementById('confirmModal').classList.contains('open')) { closeConfirmModal(); return true; }
  if (document.getElementById('universalSheet').classList.contains('open')) { closeSheet(); return true; }
  if (document.getElementById('cameraOverlay').classList.contains('open')) { closeCameraOverlay(); return true; }
  if (document.getElementById('completeScreen').classList.contains('open')) { finishAndCloseRitual(); return true; }
  if (document.getElementById('ritualScreen').classList.contains('open')) { closeRitualLogger(); return true; }
  if (document.getElementById('journeyScreen').classList.contains('open')) { closeJourneyScreen(); return true; }
  for (const id of ['skinTypeScreen', 'profileScreen', 'remindersScreen', 'waterScreen']) {
    if (document.getElementById(id).classList.contains('open')) {
      if (id === 'waterScreen') closeWaterScreen(); else closeSubScreen(id);
      return true;
    }
  }
  for (const id of ['selectorOverlay', 'cameraOverlay', 'compareOverlay', 'reelOverlay']) {
    if (document.getElementById(id).classList.contains('open')) {
      if (id === 'cameraOverlay') closeCameraOverlay();
      else if (id === 'reelOverlay') closeReelOverlay();
      else document.getElementById(id).classList.remove('open');
      return true;
    }
  }
  return false;
};

/* Boot */
renderHome();
renderShelf();
renderCalendar();
renderSettings();
loadNativePhotos();

function renderMirrorCompare() {
  const card = document.getElementById('mirrorCompareCard');
  if (!card) return;
  if (!mirrorPhotos || mirrorPhotos.length < 2) {
    card.style.display = 'none';
    return;
  }
  const first = mirrorPhotos[0];
  const latest = mirrorPhotos[mirrorPhotos.length - 1];
  document.getElementById('compareBeforeImg').src = first.url;
  document.getElementById('compareAfterImg').src = latest.url;
  document.getElementById('compareBeforeTag').textContent = 'Day 1';
  document.getElementById('compareAfterTag').textContent = `Day ${mirrorPhotos.length}`;
  document.getElementById('mirrorCompareMeta').textContent = `${first.label || 'Day 1'} → ${latest.label || 'Latest'}`;
  card.style.display = 'block';
  updateCompareSlider(50);
}

function updateCompareSlider(val) {
  const pct = Math.min(95, Math.max(5, Number(val) || 50));
  const clip = document.getElementById('compareBeforeClip');
  const div = document.getElementById('compareDivider');
  const range = document.getElementById('compareRange');
  if (clip) clip.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
  if (div) div.style.left = `${pct}%`;
  if (range && Number(range.value) !== pct) range.value = pct;
}

// Gradually refresh circadian theme every 60 seconds
setInterval(() => {
  const prev = activePhase;
  applyCircadianTheme();
  if (prev !== activePhase) renderHome();
}, 60000);


/* =========================================================
   11. V19 SHOPPING-GRADE SEARCH, VERSATILE DETAIL & LONG-PRESS EDIT
   ========================================================= */
let prodSearchCat = 'popular';
let prodSearchDebounce = null;
let prodSearchReqCounter = 0;
let activeSearchReqId = '';
let lastOnlineResults = [];
let selectedDetailProduct = null;

/* ---- Long-Press (450ms) Menu for Shelf & Vault Products ---- */
let shelfLpTimer = null;
let shelfLpTriggered = false;
let editingPhotoTarget = null; // { list: 'active'|'vault', key: id|index }

function startShelfLongPress(listType, key) {
  cancelShelfLongPress();
  shelfLpTriggered = false;
  shelfLpTimer = setTimeout(() => {
    shelfLpTriggered = true;
    haptic('success');
    openShelfLongPressMenu(listType, key);
  }, 460);
}

function cancelShelfLongPress() {
  if (shelfLpTimer) {
    clearTimeout(shelfLpTimer);
    shelfLpTimer = null;
  }
}

function handleShelfCardClick(id) {
  if (shelfLpTriggered) {
    shelfLpTriggered = false;
    return;
  }
  openInspector(id);
}

function getShelfItemByRef(listType, key) {
  if (listType === 'vault') return state.vault[Number(key)] || null;
  return state.products.find(x => x.id === key) || null;
}

function openShelfLongPressMenu(listType, key) {
  const item = getShelfItemByRef(listType, key);
  if (!item) return;
  openSheet(`
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px;">
      <div class="insp-pure-thumb">${renderProductThumb(item, 'lp_' + key)}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:16px;font-weight:700;line-height:1.25;">${item.name}</div>
        <div style="font-size:12px;color:var(--ink-3);margin-top:2px;">${item.brand || item.sub || 'Skincare'}</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      <button class="btn-secondary" onclick="openEditProductNameSheet('${listType}','${key}')">Edit Product Name</button>
      <button class="btn-secondary" onclick="triggerCustomProductPhoto('${listType}','${key}')">Change Custom Photo</button>
      <button class="btn-secondary" style="color:var(--red);" onclick="removeShelfItem('${listType}','${key}')">Remove Product</button>
    </div>
  `);
}

function openEditProductNameSheet(listType, key) {
  const item = getShelfItemByRef(listType, key);
  if (!item) return;
  const safeVal = (item.name || '').replace(/"/g, '&quot;');
  openSheet(`
    <div style="font-size:17px;font-weight:700;margin-bottom:12px;">Edit Product Name</div>
    <input class="field-input" id="editProdNameInp" value="${safeVal}" placeholder="Enter product name" />
    <div style="display:flex;gap:8px;margin-top:16px;">
      <button class="btn-secondary" onclick="closeSheet()">Cancel</button>
      <button class="btn-primary" onclick="saveEditedProductName('${listType}','${key}')">Save</button>
    </div>
  `);
  setTimeout(() => {
    const inp = document.getElementById('editProdNameInp');
    if (inp) { inp.focus(); inp.select(); }
  }, 120);
}

function saveEditedProductName(listType, key) {
  const item = getShelfItemByRef(listType, key);
  const val = (document.getElementById('editProdNameInp')?.value || '').trim();
  if (!item || !val) return;
  item.name = val;
  saveState();
  closeSheet();
  renderShelf();
  renderHome();
  showToast('Updated', 'Product name saved.');
}

function triggerCustomProductPhoto(listType, key) {
  editingPhotoTarget = { listType, key };
  closeSheet();
  const inp = document.getElementById('customProductPhotoInput');
  if (inp) {
    inp.value = '';
    inp.click();
  }
}

function handleCustomProductPhoto(e) {
  const file = e.target && e.target.files && e.target.files[0];
  if (!file || !editingPhotoTarget) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 420;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      const item = getShelfItemByRef(editingPhotoTarget.listType, editingPhotoTarget.key);
      if (item) {
        item.imageUrl = dataUrl;
        saveState();
        renderShelf();
        showToast('Photo Updated', 'Custom product photo saved.');
      }
      editingPhotoTarget = null;
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function removeShelfItem(listType, key) {
  if (listType === 'vault') {
    state.vault.splice(Number(key), 1);
  } else {
    state.products = state.products.filter(x => x.id !== key);
  }
  saveState();
  closeSheet();
  renderShelf();
  renderHome();
  showToast('Removed', 'Product removed from your shelf.');
}

/* ---- Online Shopping Product Search ---- */
function openProductSearchScreen() {
  haptic('light');
  prodSearchCat = 'popular';
  const inp = document.getElementById('prodSearchInput');
  if (inp) inp.value = '';
  const clr = document.getElementById('prodSearchClearBtn');
  if (clr) clr.style.display = 'none';
  document.querySelectorAll('#prodFilterChips .ps-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cat === 'popular');
  });
  document.getElementById('productSearchScreen').classList.add('open');
  triggerOnlineProductSearch('');
}

function closeProductSearchScreen() {
  document.getElementById('productSearchScreen').classList.remove('open');
}

function quickSearchBrand(brandName) {
  haptic('light');
  const inp = document.getElementById('prodSearchInput');
  if (inp) inp.value = brandName;
  const clr = document.getElementById('prodSearchClearBtn');
  if (clr) clr.style.display = 'flex';
  triggerOnlineProductSearch(brandName);
}

function clearProdSearch() {
  const inp = document.getElementById('prodSearchInput');
  if (inp) { inp.value = ''; inp.focus(); }
  const clr = document.getElementById('prodSearchClearBtn');
  if (clr) clr.style.display = 'none';
  triggerOnlineProductSearch('');
}

function setProdSearchCat(cat) {
  prodSearchCat = cat;
  haptic('light');
  document.querySelectorAll('#prodFilterChips .ps-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cat === cat);
  });
  const q = (document.getElementById('prodSearchInput')?.value || '').trim();
  triggerOnlineProductSearch(q);
}

function onProdSearchInput() {
  const inp = document.getElementById('prodSearchInput');
  const q = (inp ? inp.value : '').trim();
  const clr = document.getElementById('prodSearchClearBtn');
  if (clr) clr.style.display = q.length ? 'flex' : 'none';
  clearTimeout(prodSearchDebounce);
  prodSearchDebounce = setTimeout(() => triggerOnlineProductSearch(q), 320);
}

function renderProdSearchSkeleton() {
  const area = document.getElementById('prodSearchResultsArea');
  if (!area) return;
  const rows = Array.from({ length: 6 }).map(() => `
    <div class="ps-skel-row">
      <div class="ps-skel-thumb"></div>
      <div class="ps-skel-lines">
        <div class="ps-skel-line w70"></div>
        <div class="ps-skel-line w35"></div>
      </div>
    </div>
  `).join('');
  area.innerHTML = `<div class="ps-section-kicker">SEARCHING SKINCARE CATALOG...</div><div class="ps-list-card">${rows}</div>`;
}

function triggerOnlineProductSearch(query) {
  const reqId = 'req_' + (++prodSearchReqCounter);
  activeSearchReqId = reqId;
  renderProdSearchSkeleton();

  if (window.AndroidBridge && window.AndroidBridge.searchOnlineProducts) {
    window.AndroidBridge.searchOnlineProducts(query || '', prodSearchCat || 'popular', reqId);
  } else {
    // Direct web preview fallback using Minimalist storefront JSON
    const q = encodeURIComponent((query || 'cleanser').trim());
    fetch(`https://beminimalist.co/search/suggest.json?q=${q}&resources[type]=product&resources[limit]=16`)
      .then(r => r.json())
      .then(data => {
        const prods = (data?.resources?.results?.products || []).map((p, i) => ({
          id: 'web_' + (p.id || i),
          title: p.title,
          brand: p.vendor || 'Minimalist',
          image: (p.image || '').startsWith('//') ? 'https:' + p.image : (p.image || ''),
          description: (p.body || '').replace(/<[^>]*>/g, ' ').trim().slice(0, 260) || 'Skincare formulation.',
          category: 'skincare',
          shape: 'dropper',
          uses: 45
        }));
        window.onOnlineProductsResult(reqId, JSON.stringify(prods));
      })
      .catch(() => window.onOnlineProductsResult(reqId, '[]'));
  }
}

window.onOnlineProductsResult = function (reqId, jsonStr) {
  if (reqId !== activeSearchReqId) return;
  let items = [];
  try { items = JSON.parse(jsonStr || '[]'); } catch (e) { items = []; }
  lastOnlineResults = Array.isArray(items) ? items : [];
  renderOnlineSearchResults(lastOnlineResults);
};

function isProductOnShelf(title) {
  const norm = (title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return state.products.some(p => (p.name || '').toLowerCase().replace(/[^a-z0-9]/g, '') === norm);
}

function renderOnlineSearchResults(items) {
  const area = document.getElementById('prodSearchResultsArea');
  if (!area) return;

  if (!items.length) {
    area.innerHTML = `
      <div class="ps-empty-box">
        <div class="ps-empty-title">No products found</div>
        <div class="ps-empty-sub">Try searching a brand like "Minimalist", "Cetaphil", "Simple", "CeraVe", "Pilgrim", or "Bioderma".</div>
      </div>
    `;
    return;
  }

  const onShelf = [];
  const notOnShelf = [];
  items.forEach((item, idx) => {
    const entry = { ...item, _idx: idx };
    if (isProductOnShelf(item.title)) onShelf.push(entry);
    else notOnShelf.push(entry);
  });

  const buildRows = (list, added) => list.map(item => `
    <div class="ps-item-row" onclick="openProductDetail(${item._idx})">
      <div class="ps-item-thumb-wrap">
        <img src="${item.image}" class="ps-item-thumb" alt="" loading="lazy" />
      </div>
      <div class="ps-item-info">
        <div class="ps-item-title">${item.title}</div>
        <div class="ps-item-brand">${item.brand}</div>
      </div>
      <div class="ps-item-radio ${added ? 'added' : ''}">
        ${added ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>` : ''}
      </div>
    </div>
  `).join('');

  let htmlOut = '';
  if (onShelf.length) {
    htmlOut += `<div class="ps-section-kicker">ON YOUR SHELF</div><div class="ps-list-card">${buildRows(onShelf, true)}</div>`;
  }
  if (notOnShelf.length) {
    htmlOut += `<div class="ps-section-kicker">NOT ON YOUR SHELF YET</div><div class="ps-list-card">${buildRows(notOnShelf, false)}</div>`;
  }
  area.innerHTML = htmlOut;
}

/* ---- Versatile Product Detail Screen (No Ritual Step Selector) ---- */
function extractProductActives(text) {
  const known = [
    'Salicylic Acid', 'Niacinamide', 'Vitamin C', 'Hyaluronic Acid', 'Ceramides',
    'Glycolic Acid', 'Retinol', 'Alpha Arbutin', 'Vitamin B5', 'LHA', 'Zinc',
    'SPF 50', 'SPF 60', 'PA++++', 'Centella', 'Snail Mucin', 'Azelaic Acid', 'Peptides'
  ];
  const lower = (text || '').toLowerCase();
  return known.filter(k => lower.includes(k.toLowerCase())).slice(0, 4);
}

function extractPackSize(text) {
  const m = (text || '').match(/\b(\d+\s?(?:ml|g|gm|oz))\b/i);
  return m ? m[1].replace(/\s+/, ' ') : '';
}

function openProductDetail(resultIdx) {
  const item = lastOnlineResults[resultIdx];
  if (!item) return;
  haptic('light');
  selectedDetailProduct = item;

  const fullText = (item.title || '') + ' ' + (item.description || '');
  const packSize = extractPackSize(fullText);
  const actives = extractProductActives(fullText);

  document.getElementById('pdHeaderBrand').textContent = item.brand || 'Product Details';
  document.getElementById('pdBrandTag').textContent = item.brand || 'Skincare';
  document.getElementById('pdCatTag').textContent = (item.category || 'Skincare').replace(/^./, c => c.toUpperCase());

  const szEl = document.getElementById('pdSizeTag');
  if (szEl) {
    szEl.style.display = packSize ? 'inline-flex' : 'none';
    if (packSize) szEl.textContent = packSize;
  }

  document.getElementById('pdTitle').textContent = item.title || 'Skincare Product';
  document.getElementById('pdDesc').textContent = item.description || 'Authentic skincare formulation ready for your daily ritual.';
  document.getElementById('pdBottleImg').src = item.image;
  document.getElementById('pdUsesInput').value = String(item.uses || 45);
  updateDetailEstSub();

  const actRow = document.getElementById('pdActivesRow');
  if (actRow) {
    actRow.style.display = actives.length ? 'flex' : 'none';
    actRow.innerHTML = actives.map(a => `<span class="pd-active-chip">${a}</span>`).join('');
  }

  const already = isProductOnShelf(item.title);
  const addBtn = document.getElementById('pdAddToShelfBtn');
  if (addBtn) addBtn.textContent = already ? 'Add Another to Shelf' : 'Add to Shelf';

  document.getElementById('productDetailScreen').classList.add('open');
}

function closeProductDetailScreen() {
  document.getElementById('productDetailScreen').classList.remove('open');
}

function stepDetailUses(delta) {
  const inp = document.getElementById('pdUsesInput');
  if (!inp) return;
  haptic('light');
  const next = Math.min(365, Math.max(5, (Number(inp.value) || 45) + delta));
  inp.value = String(next);
  updateDetailEstSub();
}

function setDetailUses(val) {
  const inp = document.getElementById('pdUsesInput');
  if (!inp) return;
  haptic('light');
  inp.value = String(val);
  updateDetailEstSub();
}

function updateDetailEstSub() {
  const inp = document.getElementById('pdUsesInput');
  const sub = document.getElementById('pdEstEmptySub');
  if (!inp || !sub) return;
  const uses = Math.max(5, Number(inp.value) || 45);
  sub.textContent = `Est. finishes around ${formatShortEstDate(uses)}`;
}

function addDetailProductToShelf() {
  if (!selectedDetailProduct) return;
  const uses = Math.max(5, Number(document.getElementById('pdUsesInput')?.value) || selectedDetailProduct.uses || 45);
  const autoShape = selectedDetailProduct.shape || 'dropper';
  const colorByShape = { pump: '#60A5FA', dropper: '#FBBF24', jar: '#94A3B8', tube: '#FB923C' };
  state.products.push({
    id: 'p_' + Date.now(),
    name: selectedDetailProduct.title,
    sub: selectedDetailProduct.brand || 'Skincare',
    brand: selectedDetailProduct.brand || 'Skincare',
    category: selectedDetailProduct.category || 'skincare',
    description: selectedDetailProduct.description || '',
    imageUrl: selectedDetailProduct.image,
    shape: autoShape,
    color: colorByShape[autoShape] || '#2AA89B',
    count: 0,
    target: uses,
    essential: false
  });
  saveState();
  haptic('success');
  closeProductDetailScreen();
  closeProductSearchScreen();
  renderShelf();
  renderHome();
  showToast('Added to Shelf', `${selectedDetailProduct.title} added.`);
}


/* =========================================================
   12. V21 HISTORY RITUAL DETAIL SHEET, SPLASH & ONBOARDING
   ========================================================= */
function openRitualLogDetail(logId) {
  const log = (state.logs || []).find(l => l.id === logId);
  if (!log) return;
  haptic('light');
  const period = getLogPeriod(log);
  const isPM = period === 'PM';
  const dObj = new Date(log.date + 'T12:00:00');
  const dateStr = dObj.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const timeStr = log.ts ? new Date(log.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';

  const usedItems = (log.productSnapshots && log.productSnapshots.length)
    ? log.productSnapshots
    : (log.productIds || []).map(pid => {
        const pr = state.products.find(x => x.id === pid) || (state.vault || []).find(x => x.id === pid);
        return pr ? { name: pr.name, brand: pr.brand || pr.sub || 'Skincare', imageUrl: pr.imageUrl || '' } : { name: 'Skincare Product', brand: 'Logged step', imageUrl: '' };
      });

  const listHtml = usedItems.length
    ? usedItems.map((item, idx) => `
        <div class="log-prod-row">
          <div class="log-prod-num">${idx + 1}</div>
          <div class="log-prod-thumb">
            ${item.imageUrl ? `<img src="${item.imageUrl}" class="shelf-real-img" alt="" />` : `<span style="font-size:15px;">✦</span>`}
          </div>
          <div style="flex:1;min-width:0;">
            <div class="log-prod-name">${item.name}</div>
            <div class="log-prod-brand">${item.brand || 'Skincare'}</div>
          </div>
        </div>
      `).join('')
    : `<div style="font-size:13px;color:var(--ink-3);padding:8px 0;">No product details saved for this ritual.</div>`;

  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
      <span class="hw-phase-pill ${isPM ? 'pm' : 'am'}">${isPM ? '☾ Night Ritual' : '☀ Day Ritual'}</span>
      <span style="font-size:12px;color:var(--ink-3);font-weight:600;">${dateStr}${timeStr ? ' • ' + timeStr : ''}</span>
    </div>
    <div style="font-size:19px;font-weight:800;margin:6px 0 14px;">Products Used (${usedItems.length})</div>
    <div class="log-prod-list">${listHtml}</div>
    <button class="btn-secondary" style="margin-top:16px;" onclick="closeSheet()">Close</button>
  `);
}

/* ---- V21 Splash Screen & 5-Step Onboarding Controller ---- */
let obCurrentStep = 0;
let obGoalDays = 14;
let obSelectedSkin = 'Oily';
const OB_GOALS = [
  { days: 7, quote: 'A focused 7-day reset to kickstart your glow.' },
  { days: 14, quote: 'Build visible barrier clarity & lasting rhythm.' },
  { days: 30, quote: 'Full 30-day skin cell cycle transformation.' }
];

function initSplashAndOnboarding() {
  if (!state.onboardingDone) {
    openOnboardingFlow();
  }
}

function openOnboardingFlow() {
  obCurrentStep = 0;
  obGoalDays = state.goalDays || 14;
  obSelectedSkin = state.profile.skinType || 'Oily';
  renderOnboardingSkinTypes();
  onOnboardingGoalSlide(obGoalDays === 7 ? 0 : obGoalDays === 30 ? 2 : 1);
  updateOnboardingDots(0);
  const ov = document.getElementById('onboardingOverlay');
  if (ov) ov.classList.add('open');
}

function updateOnboardingDots(stepIdx) {
  document.querySelectorAll('#obProgressDots .ob-dot').forEach((d, i) => {
    d.classList.toggle('active', i === stepIdx);
    d.classList.toggle('done', i < stepIdx);
  });
}

function nextOnboardingStep(nextIdx) {
  haptic('light');
  const prevEl = document.getElementById('obStep' + obCurrentStep);
  const nextEl = document.getElementById('obStep' + nextIdx);
  if (prevEl) {
    prevEl.classList.remove('active');
    prevEl.classList.add('exit-left');
    setTimeout(() => prevEl.classList.remove('exit-left'), 420);
  }
  obCurrentStep = nextIdx;
  if (nextIdx === 4) {
    const sumEl = document.getElementById('obAllSetSummary');
    if (sumEl) {
      sumEl.textContent = `Your ${obGoalDays}-day streak goal & ${obSelectedSkin} skin profile are locked in. Let’s build your healthiest skin yet.`;
    }
  }
  if (nextEl) nextEl.classList.add('active');
  updateOnboardingDots(nextIdx);
}

function setOnboardingGoalIdx(idx) {
  const rng = document.getElementById('obGoalRange');
  if (rng) rng.value = String(idx);
  onOnboardingGoalSlide(idx);
}

function onOnboardingGoalSlide(val) {
  const idx = Math.max(0, Math.min(2, Number(val)));
  const g = OB_GOALS[idx];
  obGoalDays = g.days;
  haptic('light');
  const numEl = document.getElementById('obGoalNum');
  const qEl = document.getElementById('obGoalQuote');
  const fillEl = document.getElementById('obGoalFill');
  const badgeEl = document.getElementById('obGoalBadge');
  if (numEl) numEl.textContent = String(g.days);
  if (qEl) qEl.textContent = g.quote;
  if (fillEl) fillEl.style.width = (idx * 50) + '%';
  if (badgeEl) {
    badgeEl.classList.remove('pop');
    void badgeEl.offsetWidth;
    badgeEl.classList.add('pop');
  }
  for (let i = 0; i < 3; i++) {
    const m = document.getElementById('obMark' + i);
    if (m) m.classList.toggle('active', i === idx);
  }
}

function commitOnboardingGoal() {
  state.goalDays = obGoalDays;
  saveState(false);
  nextOnboardingStep(2);
}

function renderOnboardingSkinTypes() {
  const box = document.getElementById('obSkinTypeList');
  if (!box) return;
  box.innerHTML = SKIN_TYPES.map(st => {
    const sel = st.key === obSelectedSkin;
    return `<div class="skin-option-card ${sel ? 'selected' : ''}" onclick="obSelectedSkin='${st.key}';haptic('light');renderOnboardingSkinTypes();">
      <div class="skin-icon-circle">${st.icon}</div>
      <div style="flex:1;">
        <div class="skin-opt-name">${st.key}</div>
        <div class="skin-opt-desc">${st.desc}</div>
      </div>
      <div class="skin-radio">${sel ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>` : ''}</div>
    </div>`;
  }).join('');
}

function saveOnboardingSkinType() {
  state.profile.skinType = obSelectedSkin;
  saveState(false);
  nextOnboardingStep(3);
}

function onboardingGoogleSignIn() {
  haptic('light');
  if (window.AndroidBridge && window.AndroidBridge.startGoogleSignIn) {
    window.AndroidBridge.startGoogleSignIn();
  } else {
    showToast('Android Feature', 'Google Sign-In works inside the installed APK.');
    nextOnboardingStep(4);
  }
}

function finishOnboarding() {
  haptic('success');
  state.onboardingDone = true;
  state.goalDays = obGoalDays;
  state.profile.skinType = obSelectedSkin;
  saveState(true);
  const ov = document.getElementById('onboardingOverlay');
  if (ov) {
    ov.classList.add('closing');
    setTimeout(() => {
      ov.classList.remove('open', 'closing');
      renderHome();
      renderCalendar();
      renderSettings();
    }, 440);
  }
}

initSplashAndOnboarding();
