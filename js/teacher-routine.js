/* js/teacher-routine.js — শিক্ষকের রুটিন + আজকের সারাংশ */
// ============================================================
// TEACHER ROUTINE: my weekly routine + today's full schedule
// ============================================================
let teacherRoutineView = 'mine';
let todayRoutineCache = null;
let teacherWaCol = false;
const ROOM_RE = /^[A-Za-z0-9][A-Za-z0-9 \/-]{0,19}$/;
let todayOnlyMine = false;
let todayYear = '';

function parseSlotEndMinutes(slot) {
  const m = String(slot || '').match(/-\s*(\d{1,2})[.:](\d{2})/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  if (h < 8) h += 12;
  return h * 60 + parseInt(m[2], 10);
}

function slotStatus(slot, nowMin) {
  const st = parseSlotStartMinutes(slot), en = parseSlotEndMinutes(slot);
  if (st === null || en === null) return 'upcoming';
  if (nowMin < st) return 'upcoming';
  return nowMin < en ? 'ongoing' : 'done';
}

function routineSegHtml(view) {
  const b = (v, label) => `<button onclick="loadTeacherRoutineView('${v}')" class="seg-btn ${view === v ? 'active' : ''}">${label}</button>`;
  return `<div class="seg">${b('mine', '📅 My Routine')}${b('today', '🗓️ Today\u2019s Classes')}</div>`;
}

async function loadTeacherRoutineView(view) {
  teacherRoutineView = view === 'today' ? 'today' : 'mine';
  if (liveReportInterval) { clearInterval(liveReportInterval); liveReportInterval = null; }
  const el = document.getElementById('teacherContent');
  if (!el || !currentTeacher) return;
  el.innerHTML = '<p class="text-center text-gray-500 py-8">⏳ Loading...</p>';
  try {
    if (teacherRoutineView === 'today') {
      const bd = getBangladeshNow();
      const raw = await fetchRoutineData({ day: bd.day });
      const list = sortRoutineData(await enrichRoutineData(raw));
      todayRoutineCache = { bd, list };
      renderTodayRoutine(true);
      liveReportInterval = setInterval(() => renderTodayRoutine(false), 60000);
      return;
    }
    const raw = await fetchRoutineData({ teacherId: currentTeacher.id });
    const sorted = sortRoutineData(await enrichRoutineData(raw));
    currentRoutineData = sorted;
    currentRoutineContext = { view: 'teacher', teacherId: currentTeacher.id, filterInfo: `Teacher: ${currentTeacher.name}` };
    if (!sorted.length) {
      el.innerHTML = routineSegHtml('mine') + '<div class="bg-gray-50 dark:bg-gray-700 rounded-xl p-8 text-center"><p class="text-4xl mb-2">📭</p><p class="text-gray-500 dark:text-gray-400">No routine assigned</p><p class="text-xs text-gray-400 dark:text-gray-500 mt-1">Ask the admin to add day & time in Mapping</p></div>';
      return;
    }
    el.innerHTML = `
      ${routineSegHtml('mine')}
      <div class="flex justify-between items-center flex-wrap gap-2 mb-3">
        <h3 class="text-lg font-bold dark:text-white">📅 My Class Routine</h3>
        <div class="flex gap-2">
          <button onclick="exportRoutineExcel()" class="bg-emerald-600 text-white px-3 py-2 rounded-lg text-sm font-bold btn-pop">📊 Excel</button>
          <button onclick="exportRoutinePDF()" class="bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-bold btn-pop">📄 PDF</button>
        </div>
      </div>
      <p class="text-xs text-gray-500 dark:text-gray-400 mb-3">Total <span class="num-display">${sorted.length}</span> classes · auto-synced from admin mapping</p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">${renderRoutineCards(sorted, { showTeacher: false, showSession: true })}</div>`;
  } catch (err) {
    el.innerHTML = `<div class="bg-red-50 dark:bg-red-900/30 p-4 rounded-xl text-center"><p class="text-red-500 mb-2">❌ ${escapeHtml(err.message || 'Load failed')}</p><button onclick="loadTeacherRoutineView('${teacherRoutineView}')" class="bg-lime-600 text-white px-4 py-2 rounded-xl font-bold btn-pop">🔄 Retry</button></div>`;
  }
}

function setTodayFilter(kind, value) {
  if (kind === 'mine') todayOnlyMine = !!value; else todayYear = value || '';
  renderTodayRoutine(true);
}

function renderTodayRoutine(force) {
  const el = document.getElementById('teacherContent');
  if (!el || !todayRoutineCache || !currentTeacher) return;
  if (!force && !document.getElementById('todayRoutineRoot')) return;
  const { bd, list } = todayRoutineCache;
  const nowMin = getBangladeshNow().minutes;
  const isMine = r => String(r.teacher_id) === String(currentTeacher.id);
  const years = [...new Set(list.map(r => r.year))];
  if (todayYear && !years.includes(todayYear)) todayYear = '';
  const shown = list.filter(r => (!todayOnlyMine || isMine(r)) && (!todayYear || r.year === todayYear));
  currentRoutineData = shown;
  const dateLabel = new Date(bd.dateStr + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  currentRoutineContext = { view: 'teacher-today', filterInfo: `Today · ${dateLabel}${todayOnlyMine ? ' · My classes' : ' · All teachers'}${todayYear ? ' · ' + todayYear : ''}` };

  const ongoing = shown.filter(r => slotStatus(r.time_slot, nowMin) === 'ongoing').length;
  const slots = {};
  shown.forEach(r => { (slots[r.time_slot] = slots[r.time_slot] || []).push(r); });
  const labels = { ongoing: '● Ongoing now', upcoming: 'Upcoming', done: 'Finished' };
  const body = Object.keys(slots).sort((a, b) => routineTimeRank(a) - routineTimeRank(b)).map(slot => {
    const st = slotStatus(slot, nowMin);
    return `<div class="today-slot ${st}">
      <div class="slot-time"><span class="num-display">${escapeHtml(slot)}</span><span class="slot-status">${labels[st]}</span></div>
      <div class="flex-1 min-w-0">${slots[slot].map(r => `<div class="today-item ${isMine(r) ? 'mine' : ''}">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <b class="text-sm dark:text-white break-words">${escapeHtml(courseLabel(r.course_code, r.course_name))}</b>
          <span class="flex gap-1 items-center">${r.room ? `<span class="chip chip-day">🚪 ${escapeHtml(r.room)}</span>` : ''}${isMine(r) ? '<span class="chip bg-indigo-600 text-white">You</span>' : ''}<span class="chip bg-gray-100 text-gray-600 num-display">${escapeHtml(yearLabel(r.year))}</span></span>
        </div>
        <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">👨‍🏫 ${escapeHtml(r.teacher_name)}</p>
      </div>`).join('')}</div>
    </div>`;
  }).join('');

  el.innerHTML = `<div id="todayRoutineRoot">
    ${routineSegHtml('today')}
    <div class="flex justify-between items-start flex-wrap gap-2 mb-3">
      <div><h3 class="text-lg font-bold dark:text-white">🗓️ Today\u2019s Classes</h3><p class="text-xs text-gray-500 dark:text-gray-400">${escapeHtml(dateLabel)} · auto-refreshes every minute</p></div>
      <div class="flex gap-2">
        <button onclick="exportRoutineExcel()" class="bg-emerald-600 text-white px-3 py-2 rounded-lg text-sm font-bold btn-pop">📊 Excel</button>
        <button onclick="exportRoutinePDF()" class="bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-bold btn-pop">📄 PDF</button>
      </div>
    </div>
    <div class="grid grid-cols-3 gap-2 mb-3 text-center">
      <div class="bg-indigo-50 dark:bg-indigo-900/30 rounded-xl p-2"><p class="text-xl font-extrabold text-indigo-600 dark:text-indigo-300 num-display">${list.length}</p><p class="text-[10px] font-semibold text-gray-500 dark:text-gray-400">All classes</p></div>
      <div class="bg-purple-50 dark:bg-purple-900/30 rounded-xl p-2"><p class="text-xl font-extrabold text-purple-600 dark:text-purple-300 num-display">${list.filter(isMine).length}</p><p class="text-[10px] font-semibold text-gray-500 dark:text-gray-400">Mine</p></div>
      <div class="bg-emerald-50 dark:bg-emerald-900/30 rounded-xl p-2"><p class="text-xl font-extrabold text-emerald-600 dark:text-emerald-300 num-display">${ongoing}</p><p class="text-[10px] font-semibold text-gray-500 dark:text-gray-400">Ongoing</p></div>
    </div>
    <div class="flex gap-2 items-center flex-wrap mb-4">
      <label class="flex items-center gap-2 text-sm font-semibold dark:text-white"><input type="checkbox" ${todayOnlyMine ? 'checked' : ''} onchange="setTodayFilter('mine', this.checked)"> Only my classes</label>
      <select onchange="setTodayFilter('year', this.value)" class="border-2 rounded-xl px-3 py-1.5 text-sm dark:bg-gray-700 dark:text-white dark:border-gray-600"><option value="">All years</option>${years.map(y => `<option ${y === todayYear ? 'selected' : ''}>${escapeHtml(y)}</option>`).join('')}</select>
    </div>
    ${shown.length ? body : '<div class="bg-gray-50 dark:bg-gray-700 rounded-xl p-8 text-center"><p class="text-4xl mb-2">🌿</p><p class="text-gray-500 dark:text-gray-400">No classes scheduled for today</p></div>'}
  </div>`;
}

// flush (not drop) pending mark auto-saves when leaving a tab
function flushPendingMarkSaves() {
  try {
    Object.keys(markSaveTimers).forEach(sid => {
      clearTimeout(markSaveTimers[sid]);
      const inp = document.querySelector(`input[data-student-id="${CSS.escape(String(sid))}"]`);
      if (inp && String(inp.value).trim() !== '') saveMark(sid, inp.value, inp);
    });
    markSaveTimers = {};
  } catch (e) { console.warn('flush marks', e); }
}

function markActiveTab(containerId, tab) {
  const c = document.getElementById(containerId);
  if (!c) return;
  c.querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.getAttribute('onclick') || '').includes("'" + tab + "'")));
}
const _origShowAdminTab = showAdminTab;
showAdminTab = async function (tab) { markActiveTab('adminTabs', tab); return _origShowAdminTab(tab); };
const _origShowTeacherTab = showTeacherTab;
showTeacherTab = async function (tab) { flushPendingMarkSaves(); markActiveTab('teacherTabsDesktop', tab); return _origShowTeacherTab(tab); };


(function cleanPinCache() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith('amc_last_session_')).forEach(k => {
      try { const x = JSON.parse(localStorage.getItem(k)); if (!x || !x.expires_at || new Date(x.expires_at) <= new Date()) localStorage.removeItem(k); }
      catch (e) { localStorage.removeItem(k); }
    });
  } catch (e) { console.warn(e); }
})();
