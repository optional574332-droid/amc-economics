/* js/student.js — স্টুডেন্ট প্যানেল */
// ============================================================
// STUDENT PANEL
// ============================================================
let currentStudentToken = null;
try { currentStudentToken = localStorage.getItem('amc_student_token') || null; } catch (e) {}

async function studentLogin() {
  const session = document.getElementById('studentSession').value.trim();
  const roll = document.getElementById('studentRoll').value.trim();
  const regVerify = document.getElementById('studentRegVerify').value.trim();
  const password = document.getElementById('studentPassword')?.value || '';
  const errEl = document.getElementById('studentErr');
  errEl.textContent = '';
  setLoginButtonLoading('studentLoginBtn', true);
  showGlobalLoader();

  try {
    let { data, error } = await db.rpc('student_login_v2', {
      p_session: session,
      p_roll: roll,
      p_registration: regVerify,
      p_password: password,
      p_device_id: deviceId || null
    });

    if (!error && data?.setup_required) {
      // প্রথমবার: ছাত্র নিজের পাসওয়ার্ড তৈরি করবে
      hideGlobalLoader();
      const newPwd = await promptNewStudentPassword('🔑 Create Your Password', 'This is your first login. Create a personal password (minimum 6 characters). Do not share it with anyone.', true);
      if (!newPwd) { errEl.textContent = 'A password is required to continue.'; return; }
      showGlobalLoader();
      ({ data, error } = await db.rpc('student_set_initial_password', {
        p_session: session,
        p_roll: roll,
        p_registration: regVerify,
        p_new_password: newPwd,
        p_device_id: deviceId || null
      }));
    }

    if (error || !data?.ok || !data?.token || !data?.student) {
      errEl.textContent = data?.message || 'Student login failed. Check your details.';
      return;
    }

    currentStudentToken = data.token;
    currentStudent = data.student;
    try { localStorage.setItem('amc_student_token', data.token); } catch (e) {}

    if (data.must_change_password) {
      // অ্যাডমিন রিসেটের পর: অস্থায়ী পাসওয়ার্ড বদলাতে হবে
      hideGlobalLoader();
      const changed = await forceChangeStudentPassword(password);
      if (!changed) {
        studentSessionReset('');
        return;
      }
      showGlobalLoader();
    }

    showSection('studentDashboard');
    const dashboardLoaded = await loadStudentData();
    if (dashboardLoaded) toastSuccess(`Welcome, ${data.student.name}`);
  } catch (e) {
    console.error('Student login error:', e);
    errEl.textContent = 'Login failed. Check your connection and try again.';
  } finally {
    hideGlobalLoader();
    setLoginButtonLoading('studentLoginBtn', false);
  }
}

function studentSessionReset(message) {
  currentStudentToken = null;
  currentStudent = null;
  try { localStorage.removeItem('amc_student_token'); } catch (e) {}
  showSection('studentLogin');
  const errEl = document.getElementById('studentErr');
  if (errEl) errEl.textContent = message || '';
}

async function loadStudentData() {
  const token = currentStudentToken;
  if (!token) {
    currentStudent = null;
    showSection('studentLogin');
    return false;
  }

  try {
    const { data: dashboard, error: dashboardError } = await db.rpc('student_get_dashboard', {
      p_student_token: token
    });
    if (dashboardError || !dashboard?.ok || !dashboard?.student) {
      currentStudentToken = null;
      currentStudent = null;
      try { localStorage.removeItem('amc_student_token'); } catch (e) {}
      const err = dashboard?.message || 'Student session expired. Please log in again.';
      showSection('studentLogin');
      const errEl = document.getElementById('studentErr');
      if (errEl) errEl.textContent = err;
      return false;
    }

    const student = dashboard.student;
    currentStudent = student;
    const { data: st } = await db.rpc('student_get_status', { p_student_token: token });
    if (st?.ok && st.password_state && st.password_state !== 'ok') {
      studentSessionReset('Please log in again to set your personal password.');
      return false;
    }
    const rankInfo = (st && st.ok) ? st : {};
    const records = Array.isArray(dashboard.attendance_records) ? dashboard.attendance_records : [];
    const total = Number(dashboard.total_classes) || 0;
    const att = Number(dashboard.attended_classes) || 0;
    const pct = total > 0 ? ((att / total) * 100).toFixed(1) : 0;
    const pC = pct >= 75 ? 'emerald' : pct >= PASS_PCT ? 'amber' : 'red';

    await getCourseInfoMap();
    const { data: notices, error: noticeError } = await db.from('notices')
      .select('*')
      .or(`expires_at.is.null,expires_at.gte.${new Date().toISOString()}`)
      .order('created_at', { ascending: false })
      .limit(5);
    if (noticeError) console.warn('Student notices unavailable:', noticeError.message);

    const rawRoutines = await fetchRoutineData({ session: student.session, year: student.year });
    const enriched = await enrichRoutineData(rawRoutines);
    const sortedRoutines = sortRoutineData(enriched);

    currentRoutineData = sortedRoutines;
    currentRoutineContext = {
      view: 'student',
      session: student.session,
      year: student.year,
      filterInfo: `${yearLabel(student.year)}`
    };

    document.getElementById('studentContent').innerHTML = `
      <div class="bg-indigo-50 dark:bg-indigo-900/30 rounded-2xl p-5 mb-6 text-center">
        <p class="text-gray-500 dark:text-gray-400 text-sm">${escapeHtml(student.name)}</p>
        <p class="text-xs text-gray-400 dark:text-gray-500">${escapeHtml(student.session)} · ${escapeHtml(yearLabel(student.year))} · Roll <span class="num-display">${escapeHtml(student.class_roll)}</span></p>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div class="bg-${pC}-50 dark:bg-${pC}-900/30 rounded-2xl p-6 text-center shadow-sm">
          <p class="text-5xl font-bold text-${pC}-600 dark:text-${pC}-300 num-display mb-1">${pct}%</p>
          <p class="text-gray-600 dark:text-gray-400 font-bold">Attendance Rate</p>
          <p class="text-xs text-gray-500 dark:text-gray-500 mt-2"><span class="num-display">${att}</span> / <span class="num-display">${total}</span> classes</p>
        </div>
        <div class="bg-indigo-50 dark:bg-indigo-900/30 rounded-2xl p-6 text-center shadow-sm flex flex-col justify-center">
          <p class="text-4xl font-bold text-indigo-600 dark:text-indigo-300 num-display mb-1">${rankInfo.rank ? `#${rankInfo.rank}` : '—'}</p>
          <p class="text-gray-600 dark:text-gray-400 font-bold">Class Rank</p>
          <p class="text-xs text-gray-500 dark:text-gray-500 mt-2">${rankInfo.rank ? `Out of <span class="num-display">${rankInfo.total_students || 0}</span> active students` : 'Shown after at least 3 classes'}</p>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 justify-center mb-6">
        <button onclick="openChangeStudentPassword()" class="bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold btn-pop">🔑 Change Password</button>
        <button onclick="studentLogoutAllDevices()" class="bg-gray-700 text-white px-4 py-2 rounded-xl text-xs font-bold btn-pop">🚪 Logout All Devices</button>
      </div>
      <div id="studentExamBox" class="mb-2"></div>
      <div class="flex justify-between items-center flex-wrap gap-2 mb-3">
        <h3 class="font-bold text-lg dark:text-white flex items-center gap-2"><span>📅</span> My Class Routine</h3>
        ${sortedRoutines.length ? `
          <div class="flex gap-2">
            <button onclick="exportRoutineExcel()" class="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold btn-pop">📊 Excel</button>
            <button onclick="exportRoutinePDF()" class="bg-red-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold btn-pop">📄 PDF</button>
          </div>` : ''}
      </div>
      ${sortedRoutines.length ? `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-8">
          ${renderRoutineCards(sortedRoutines, { showTeacher: true, showSession: false })}
        </div>
      ` : '<p class="text-gray-400 text-sm mb-8 bg-gray-50 dark:bg-gray-800 p-4 rounded-xl text-center">No routine found for this year</p>'}
      <h3 class="font-bold text-lg mb-3 dark:text-white flex items-center gap-2"><span>📋</span> Attendance History</h3>
      <div class="space-y-1 mb-8 max-h-60 overflow-y-auto">
        ${records.length ? records.map(r => { const ic = { present: '✅', absent: '❌', late: '⏰', excused: '📝' }; return `<div class="bg-gray-50 dark:bg-gray-800 px-3 py-2 rounded-xl flex justify-between text-sm dark:text-white"><span>${ic[r.status] || '✅'} <span class="num-display">${escapeHtml(r.attendance_sessions?.course_code ? courseLabel(r.attendance_sessions.course_code) : '-')}</span></span><span class="text-gray-500 dark:text-gray-400 num-display">${escapeHtml(r.attendance_sessions?.date || '')}</span></div>`; }).join('') : '<p class="text-gray-400 text-sm">No records</p>'}
      </div>
      <h3 class="font-bold text-lg mb-3 dark:text-white flex items-center gap-2"><span>📢</span> Notice Board</h3>
      ${notices?.map(n => `<div class="${n.priority === 'urgent' ? 'bg-red-50 dark:bg-red-900/20 border-l-4 border-red-500' : 'bg-pink-50 dark:bg-pink-900/20 border-l-4 border-pink-400'} p-4 rounded-r-xl mb-2 shadow-sm"><b class="dark:text-white text-base">${n.priority === 'urgent' ? '🚨 ' : ''}${escapeHtml(n.title)}</b><p class="text-sm text-gray-600 dark:text-gray-300 mt-1">${escapeHtml(n.content)}</p></div>`).join('') || '<p class="text-gray-400 text-sm">No notices</p>'}
    `;
    if (typeof exsStudentLoad === 'function') exsStudentLoad(student);
    return true;
  } catch (e) {
    console.error('Student dashboard error:', e);
    const target = document.getElementById('studentContent');
    if (target) target.innerHTML = '<p class="text-red-600 text-center py-6">Could not load student dashboard. Please try again.</p>';
    return false;
  }
}

async function promptNewStudentPassword(title, intro, allowCancel) {
  const res = await Swal.fire({
    title,
    html: `<p class="text-sm text-gray-600 mb-3">${escapeHtml(intro)}</p>
      <input id="swNewPwd1" type="password" autocomplete="new-password" class="swal2-input" placeholder="New password (min 6 chars)">
      <input id="swNewPwd2" type="password" autocomplete="new-password" class="swal2-input" placeholder="Confirm new password">`,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showCancelButton: !!allowCancel,
    confirmButtonText: 'Save Password',
    preConfirm: () => {
      const p1 = document.getElementById('swNewPwd1').value;
      const p2 = document.getElementById('swNewPwd2').value;
      if (!p1 || p1.length < 6) { Swal.showValidationMessage('Password must be at least 6 characters'); return false; }
      if (p1 === '123456') { Swal.showValidationMessage('Choose a password that is not easy to guess'); return false; }
      if (p1 !== p2) { Swal.showValidationMessage('Passwords do not match'); return false; }
      return p1;
    }
  });
  if (!res.isConfirmed || !res.value) return null;
  return res.value;
}

async function forceChangeStudentPassword(tempPassword) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const newPwd = await promptNewStudentPassword('🔑 Set a New Password', 'Your password was reset by the admin. Create a new personal password to continue.', false);
    if (!newPwd) return false;
    showGlobalLoader();
    try {
      const { data, error } = await db.rpc('student_change_password', {
        p_student_token: currentStudentToken,
        p_old_password: tempPassword,
        p_new_password: newPwd
      });
      if (!error && data?.ok) { toastSuccess('Password saved'); return true; }
      toastError(data?.message || error?.message || 'Could not save password');
      if (data?.message && /session expired|too many/i.test(data.message)) return false;
    } finally { hideGlobalLoader(); }
  }
  return false;
}

async function openChangeStudentPassword() {
  const res = await Swal.fire({
    title: '🔑 Change Password',
    html: `<input id="swCurPwd" type="password" class="swal2-input" placeholder="Current password">
      <input id="swChgPwd1" type="password" class="swal2-input" placeholder="New password (min 6 chars)">
      <input id="swChgPwd2" type="password" class="swal2-input" placeholder="Confirm new password">`,
    showCancelButton: true,
    confirmButtonText: 'Update',
    preConfirm: () => {
      const cur = document.getElementById('swCurPwd').value;
      const p1 = document.getElementById('swChgPwd1').value;
      const p2 = document.getElementById('swChgPwd2').value;
      if (!cur) { Swal.showValidationMessage('Enter current password'); return false; }
      if (!p1 || p1.trim().length < 6) { Swal.showValidationMessage('New password must be at least 6 characters'); return false; }
      if (p1 !== p2) { Swal.showValidationMessage('New passwords do not match'); return false; }
      return { cur, p1 };
    }
  });
  if (!res.isConfirmed || !res.value) return;
  showGlobalLoader();
  try {
    const { data, error } = await db.rpc('student_change_password', {
      p_student_token: currentStudentToken,
      p_old_password: res.value.cur,
      p_new_password: res.value.p1
    });
    if (error || !data?.ok) return toastError(data?.message || error?.message || 'Password update failed');
    toastSuccess('Password updated');
  } finally { hideGlobalLoader(); }
}

async function studentLogoutAllDevices() {
  const ok = await confirmAction('Logout all devices?', 'This will sign you out from all browsers and phones.', 'Logout All', '#dc2626');
  if (!ok) return;
  showGlobalLoader();
  try {
    await db.rpc('student_logout_all_devices', { p_student_token: currentStudentToken });
  } catch (e) {}
  finally { hideGlobalLoader(); }
  await logout();
}
