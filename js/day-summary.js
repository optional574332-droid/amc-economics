/* Day Summary for the teacher panel. Loaded after the page scripts so it can
   replace the existing Today Summary tab handler without disturbing other tabs. */
(() => {
  const originalShowTeacherTab = window.showTeacherTab;
  if (typeof originalShowTeacherTab !== 'function') return;

  let openedDaySummaryIds = new Set();
  let daySummaryDate = '';
  let daySummaryRequest = 0;

  function updateDaySummaryTabLabel() {
    document.querySelectorAll('#teacherTabsDesktop button').forEach(button => {
      if ((button.getAttribute('onclick') || '').includes("'todaySummary'")) {
        button.textContent = '📋 Day Summary';
      }
    });
  }

  function daySummaryDateLabel(value) {
    if (!value) return '';
    const [year, month, day] = value.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
    });
  }

  function daySummaryTime(value) {
    if (!value) return '-';
    return new Date(value).toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit'
    });
  }

  function daySummaryChip(text, classes) {
    return `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${classes}">${text}</span>`;
  }

  async function renderDaySummary(first) {
    const root = document.getElementById('teacherContent');
    if (!root || typeof currentTeacher === 'undefined' || !currentTeacher) return;

    if (!daySummaryDate) daySummaryDate = getBangladeshNow().dateStr;
    if (first) {
      openedDaySummaryIds = new Set();
      root.innerHTML = `<div class="space-y-4">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h3 class="text-lg font-bold dark:text-white">📋 Day Summary</h3>
          <button onclick="renderDaySummary(false)" class="bg-indigo-600 text-white px-3 py-2 rounded-xl text-sm font-bold btn-pop">🔄 Refresh</button>
        </div>
        <div class="flex items-end gap-2 flex-wrap rounded-xl bg-gray-50 dark:bg-gray-700 p-3">
          <label class="text-sm font-semibold dark:text-white">Select day
            <input id="daySummaryDate" type="date" value="${attrEsc(daySummaryDate)}" max="${attrEsc(getBangladeshNow().dateStr)}" onchange="selectDaySummaryDate(this.value)" class="mt-1 border-2 rounded-xl p-2 dark:bg-gray-600 dark:text-white dark:border-gray-500">
          </label>
          <span class="text-xs text-gray-500 dark:text-gray-300">Only classes with at least one Present or Late attendance record are listed.</span>
        </div>
        <p id="daySummaryMeta" class="text-xs text-gray-500 dark:text-gray-400">⏳ Loading...</p>
        <div id="daySummaryBody"></div>
      </div>`;
    }

    const body = document.getElementById('daySummaryBody');
    const meta = document.getElementById('daySummaryMeta');
    const dateInput = document.getElementById('daySummaryDate');
    if (!body || !dateInput) return;

    const requestedDate = dateInput.value;
    if (!requestedDate) {
      body.innerHTML = '<p class="text-red-500 text-center py-4">Choose a date.</p>';
      return;
    }
    daySummaryDate = requestedDate;
    const requestId = ++daySummaryRequest;
    body.innerHTML = '<p class="text-center py-4 text-gray-500 dark:text-gray-300">⏳ Loading...</p>';
    try {
      await getCourseInfoMap();
      const { data, error } = await db.rpc('t_day_summary', {
        p_token: currentTeacher.token,
        p_date: requestedDate
      });
      if (requestId !== daySummaryRequest) return;
      if (error || !data || !data.ok) {
        body.innerHTML = `<p class="text-red-500 text-center py-4">❌ ${escapeHtml(data?.message || error?.message || 'Could not load')}</p>`;
        if (meta) meta.textContent = '';
        return;
      }

      const sessions = (data.sessions || []).filter(s => Number(s.present || 0) + Number(s.late || 0) > 0);
      data.sessions = sessions;
      if (meta) meta.textContent = `${data.day}, ${daySummaryDateLabel(data.date || requestedDate)} · Updated ${daySummaryTime(new Date().toISOString())}`;
      paintDaySummary(data, body, requestedDate);

      for (const id of Array.from(openedDaySummaryIds)) {
        const box = document.getElementById('day-summary-view-' + id);
        if (box) {
          box.classList.remove('hidden');
          loadDaySummaryStudents(id, requestedDate);
        } else {
          openedDaySummaryIds.delete(id);
        }
      }
    } catch (error) {
      if (requestId === daySummaryRequest) body.innerHTML = `<p class="text-red-500 text-center py-4">❌ ${escapeHtml(error.message || String(error))}</p>`;
    }
  }

  function paintDaySummary(data, body, selectedDate) {
    const sessions = data.sessions || [];
    if (!sessions.length) {
      body.innerHTML = '<div class="rounded-xl bg-gray-50 dark:bg-gray-700 p-8 text-center"><p class="text-3xl mb-2">📭</p><p class="text-gray-500 dark:text-gray-300">No class with Present or Late attendance was recorded for this day.</p></div>';
      return;
    }

    const groups = {};
    sessions.forEach(session => {
      const key = `${session.year}|${session.session_year}`;
      (groups[key] ||= { year: session.year, sessionYear: session.session_year, sessions: [] }).sessions.push(session);
    });

    const totalPresent = sessions.reduce((sum, s) => sum + Number(s.present || 0) + Number(s.late || 0), 0);
    const activeCount = selectedDate === getBangladeshNow().dateStr
      ? sessions.filter(s => s.is_active && s.expires_at && new Date(s.expires_at) > new Date()).length
      : 0;
    const stat = (label, value, classes) => `<div class="${classes} p-2 rounded-lg text-center"><p class="text-[11px] font-bold">${label}</p><p class="text-xl font-bold num-display">${value}</p></div>`;
    let html = `<div class="grid grid-cols-2 gap-2 mb-4">
      ${stat('✅ Classes with attendance', sessions.length, 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200')}
      ${stat('👥 Present / Late records', totalPresent, 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-200')}
      ${selectedDate === getBangladeshNow().dateStr ? stat('🟢 Running now', activeCount, 'bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200') : ''}
    </div>`;

    Object.values(groups).forEach(group => {
      group.sessions.sort((a, b) => String(a.course_code).localeCompare(String(b.course_code)) || String(a.created_at).localeCompare(String(b.created_at)));
      html += `<section class="mb-4"><h4 class="font-bold dark:text-white mb-2">🎓 ${escapeHtml(yearLabel(group.year))} · Session <span class="num-display">${escapeHtml(group.sessionYear)}</span></h4><div class="space-y-2">`;
      group.sessions.forEach(session => {
        const presentLate = Number(session.present || 0) + Number(session.late || 0);
        const running = selectedDate === getBangladeshNow().dateStr && session.is_active && session.expires_at && new Date(session.expires_at) > new Date();
        const status = running
          ? daySummaryChip('🟢 Running', 'bg-blue-100 text-blue-800')
          : daySummaryChip('✅ Attendance recorded', 'bg-emerald-100 text-emerald-800');
        html += `<article class="bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl p-3">
          <div class="flex items-start justify-between gap-2 flex-wrap">
            <div><p class="font-bold dark:text-white">📚 ${escapeHtml(courseLabel(session.course_code))}</p>
              <p class="text-sm text-gray-600 dark:text-gray-300">👨‍🏫 ${escapeHtml(session.teacher_name || '-')} · 🕒 <span class="num-display">${escapeHtml(daySummaryTime(session.created_at))}</span></p>
            </div>${status}
          </div>
          <div class="flex items-center justify-between mt-2 gap-2 flex-wrap">
            <p class="text-sm dark:text-white">✅ <b class="num-display">${presentLate}</b> / <span class="num-display">${Number(session.class_size || 0)}</span> present${Number(session.absent || 0) ? ` · ❌ <span class="num-display">${Number(session.absent)}</span>` : ''}</p>
            <button onclick="toggleDaySummaryView('${attrEsc(session.id)}')" class="bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold btn-pop">👁 View</button>
          </div>
          <div id="day-summary-view-${attrEsc(session.id)}" class="hidden mt-3"></div>
        </article>`;
      });
      html += '</div></section>';
    });
    body.innerHTML = html;
  }

  async function toggleDaySummaryView(id) {
    const box = document.getElementById('day-summary-view-' + id);
    if (!box) return;
    if (!box.classList.contains('hidden')) {
      box.classList.add('hidden');
      openedDaySummaryIds.delete(id);
      return;
    }
    openedDaySummaryIds.add(id);
    box.classList.remove('hidden');
    await loadDaySummaryStudents(id, daySummaryDate);
  }

  async function loadDaySummaryStudents(id, selectedDate) {
    const box = document.getElementById('day-summary-view-' + id);
    if (!box) return;
    box.innerHTML = '<p class="text-center text-sm dark:text-gray-300">⏳ Loading...</p>';
    const { data, error } = await db.rpc('t_session_students', {
      p_token: currentTeacher.token,
      p_session_id: id,
      p_date: selectedDate
    });
    if (error || !data || !data.ok) {
      box.innerHTML = `<p class="text-red-500 text-sm">❌ ${escapeHtml(data?.message || error?.message || 'Could not load')}</p>`;
      return;
    }
    const records = sortStudents((data.records || []).map(r => ({ ...r, class_roll: r.class_roll || '' })));
    if (!records.length) {
      box.innerHTML = '<p class="text-gray-400 text-sm text-center">No attendance records.</p>';
      return;
    }
    const icons = { present: '✅', absent: '❌', late: '⏰', excused: '📝' };
    const count = status => records.filter(record => record.status === status).length;
    const cellClass = 'p-2 border dark:border-gray-600';
    const hasGeo = records.some(record => record.geo_status);
    const geoCell = record => {
      const distance = record.geo_distance_m != null ? `${record.geo_distance_m} m` : '';
      const label = { inside: `📍 ${distance}`, outside: `⚠️ ${distance}`, no_location: '❓ no location', poor_accuracy: '📡 weak GPS' }[record.geo_status];
      return `<td class="${cellClass} text-center">${escapeHtml(label || '-')}</td>`;
    };
    box.innerHTML = `<p class="text-xs mb-2 dark:text-white">✅ ${count('present')} · ⏰ ${count('late')} · ❌ ${count('absent')} · 📝 ${count('excused')}</p>
      <div class="overflow-x-auto max-h-80 overflow-y-auto"><table class="min-w-full text-xs border dark:border-gray-600">
        <thead class="bg-gray-100 dark:bg-gray-600 sticky top-0"><tr><th class="${cellClass} num-cell">Roll</th><th class="${cellClass} num-cell">Reg</th><th class="${cellClass} text-left">Name</th><th class="${cellClass}">Status</th><th class="${cellClass}">Time</th>${hasGeo ? `<th class="${cellClass}">📍</th>` : ''}</tr></thead>
        <tbody>${records.map(record => `<tr class="dark:text-white"><td class="${cellClass} text-center num-cell">${escapeHtml(record.class_roll || '-')}</td><td class="${cellClass} text-center num-cell">${escapeHtml(record.reg_no || '-')}</td><td class="${cellClass}">${escapeHtml(record.name || '-')}${record.is_irregular ? ' <span class="text-[10px] text-amber-600">(I)</span>' : ''}</td><td class="${cellClass} text-center">${icons[record.status] || ''} ${escapeHtml(record.status)}</td><td class="${cellClass} text-center num-cell">${escapeHtml(daySummaryTime(record.marked_at))}</td>${hasGeo ? geoCell(record) : ''}</tr>`).join('')}</tbody>
      </table></div>`;
  }

  function selectDaySummaryDate(value) {
    if (!value) return;
    daySummaryDate = value;
    openedDaySummaryIds = new Set();
    renderDaySummary(false);
  }

  window.renderDaySummary = renderDaySummary;
  window.toggleDaySummaryView = toggleDaySummaryView;
  window.selectDaySummaryDate = selectDaySummaryDate;
  window.showTeacherTab = async function (tab) {
    if (tab !== 'todaySummary') return originalShowTeacherTab(tab);
    flushPendingMarkSaves();
    if (pinTimerInterval) { clearInterval(pinTimerInterval); pinTimerInterval = null; }
    if (liveReportInterval) { clearInterval(liveReportInterval); liveReportInterval = null; }
    closeMoreMenu();
    markActiveTab('teacherTabsDesktop', tab);
    updateDaySummaryTabLabel();
    return renderDaySummary(true);
  };

  updateDaySummaryTabLabel();
})();
