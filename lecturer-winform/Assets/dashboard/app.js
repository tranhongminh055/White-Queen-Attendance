(function () {
  const params = new URLSearchParams(window.location.search);
  const lecturerName = params.get('name') || 'Giảng viên';
  const lecturerId = params.get('id') || 'GV';

  const initials = lecturerName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase() || 'GV';

  document.getElementById('lecturerName').textContent = lecturerName;
  document.getElementById('lecturerId').textContent = `GV: ${lecturerId}`;
  document.getElementById('lecturerAvatar').textContent = initials;

  let allClasses = [];
  let attendanceLogs = [];
  let attendanceSessions = [];
  let selectedHistoryClassId = null;
  let todaySessions = 0;

  // State for Dedicated Create Class Page
  let importedStudents = []; // [{ id, exists, fullName, email, embeddingCreated }]
  let importedRosterEntries = []; // [{ studentId, fullName, email }]
  let activeImportFilter = 'all';

  const classesGrid = document.getElementById('classesGrid');
  const searchInput = document.getElementById('searchInput');
  const studentsModal = document.getElementById('studentsModal');

  function postMsg(payload) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(payload);
    }
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function switchView(viewName) {
    if (viewName !== 'attendance' && typeof stopAttCamera === 'function') {
      stopAttCamera();
      if (typeof attState !== 'undefined' && attState.clockTimer) clearInterval(attState.clockTimer);
    }
    document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add('active');

    if (viewName === 'export' && typeof renderExportPage === 'function') {
      renderExportPage();
    }
    document.querySelectorAll('.nav-item').forEach((b) => {
      const v = b.getAttribute('data-view');
      b.classList.toggle(
        'active',
        v === viewName ||
        ((viewName === 'create-class' || viewName === 'attendance') && v === 'classes') ||
        ((viewName === 'history-sessions' || viewName === 'history-detail') && v === 'history')
      );
    });
  }

  function animateValue(el, target) {
    const start = parseInt(el.textContent || '0', 10) || 0;
    const duration = 420;
    const startTime = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = Math.round(start + (target - start) * eased);
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function renderLoadingSkeleton() {
    classesGrid.innerHTML = Array.from({ length: 3 })
      .map(() => '<div class="skeleton-card"></div>')
      .join('');
  }

  function renderClasses() {
    const query = (searchInput.value || '').trim().toLowerCase();
    const filtered = allClasses.filter((c) => {
      if (!query) return true;
      return (
        (c.className || '').toLowerCase().includes(query) ||
        (c.joinCode || '').toLowerCase().includes(query)
      );
    });

    const cardsHtml = filtered
      .map((cls, idx) => {
        const scheduleLine = [cls.scheduleText, cls.roomText].filter(Boolean).join(' · ') || 'Chưa cập nhật lịch học';
        return `
          <article class="class-card" style="--stagger: ${idx * 60}ms">
            <div class="card-top">
              <span class="code-pill">${escapeHtml(cls.joinCode)} · ${escapeHtml(cls.semester)}</span>
              <button type="button" class="copy-btn" data-copy="${escapeHtml(cls.joinCode)}" title="Sao chép mã lớp">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2"/>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
              </button>
            </div>
            <h3 class="card-title">${escapeHtml(cls.className)}</h3>
            <div class="card-meta">
              <div class="meta-line">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="9"/>
                  <polyline points="12 7 12 12 15 14"/>
                </svg>
                <span>${escapeHtml(scheduleLine)}</span>
              </div>
              <div class="meta-line">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                </svg>
                <span>${Number(cls.totalStudents || 0)}/${Math.max(Number(cls.expectedTotal || 0), Number(cls.totalStudents || 0))} sinh viên đã tham gia</span>
              </div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-card-primary" data-attend="${escapeHtml(cls.id)}">Mở điểm danh →</button>
              <button type="button" class="btn-card-secondary" data-students="${escapeHtml(cls.id)}">Xem sinh viên</button>
              <button type="button" class="btn-card-delete" data-delete="${escapeHtml(cls.id)}" title="Xóa lớp học">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                  <path d="M10 11v6M14 11v6"/>
                </svg>
              </button>
            </div>
          </article>
        `;
      })
      .join('');

    if (!filtered.length) {
      classesGrid.innerHTML = `<div style="grid-column:1/-1;padding:42px 24px;text-align:center;border:1px dashed rgba(255,255,255,0.12);border-radius:14px;color:#64748b;background:#070b10;">
        ${allClasses.length ? 'Không tìm thấy lớp học phù hợp với từ khóa.' : 'Chưa có lớp học nào. Bấm nút "+ Tạo lớp học mới" ở góc trên để tạo lớp đầu tiên.'}
      </div>`;
      return;
    }

    classesGrid.innerHTML = cardsHtml;

    classesGrid.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.getAttribute('data-copy');
        try {
          await navigator.clipboard.writeText(code);
          showToast(`Đã sao chép mã lớp ${code}!`);
        } catch {
          showToast(`Mã lớp: ${code}`);
        }
      });
    });

    classesGrid.querySelectorAll('[data-attend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-attend');
        openAttendancePage(id);
      });
    });

    classesGrid.querySelectorAll('[data-students]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-students');
        const cls = allClasses.find((c) => c.id === id);
        document.getElementById('studentsModalCode').textContent = `— ${cls ? cls.joinCode : id}`;
        document.getElementById('studentsModalTitle').textContent = cls ? cls.className : 'Danh sách sinh viên';
        document.getElementById('studentsModalBody').innerHTML = '<div style="color:#94a3b8;padding:18px 0">Đang tải dữ liệu sinh viên từ PostgreSQL...</div>';
        studentsModal.classList.add('open');
        postMsg({ action: 'class_students', classId: id });
      });
    });

    classesGrid.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete');
        const cls = allClasses.find((c) => c.id === id);
        if (confirm(`Bạn có chắc muốn xóa lớp "${cls ? cls.className : id}" (${id})?`)) {
          postMsg({ action: 'class_delete', classId: id });
        }
      });
    });
  }

  function renderHistory() {
    const semSelect = document.getElementById('historySemesterFilter');
    const searchEl = document.getElementById('historySearchInput');
    const grid = document.getElementById('historyClassesGrid');
    if (!grid) return;

    // Populate real semester options from lecturer's classes
    if (semSelect) {
      const currentVal = semSelect.value || 'ALL';
      const semesters = Array.from(new Set(allClasses.map((c) => c.semester).filter(Boolean)));
      semSelect.innerHTML = '<option value="ALL">Tất cả học kỳ</option>' +
        semesters.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      semSelect.value = semesters.includes(currentVal) ? currentVal : 'ALL';
    }

    const q = (searchEl?.value || '').trim().toLowerCase();
    const sem = semSelect?.value || 'ALL';

    const filteredClasses = allClasses.filter((cls) => {
      if (sem !== 'ALL' && cls.semester !== sem) return false;
      if (q) {
        return (
          (cls.className || '').toLowerCase().includes(q) ||
          (cls.joinCode || '').toLowerCase().includes(q) ||
          (cls.id || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    // Compute real KPIs from allClasses & attendanceSessions
    const totalClasses = allClasses.length;
    const totalSessionsCount = attendanceSessions.length;
    const avgRate = totalSessionsCount > 0
      ? Math.round((attendanceSessions.reduce((s, x) => s + Number(x.attendanceRate || 0), 0) / totalSessionsCount) * 10) / 10
      : 0;
    const absentRate = totalSessionsCount > 0 ? Math.max(0, Math.round((100 - avgRate) * 10) / 10) : 0;

    document.getElementById('histKpiClasses').textContent = totalClasses;
    document.getElementById('histKpiSessions').textContent = totalSessionsCount;
    document.getElementById('histKpiPresentRate').textContent = `${avgRate}%`;
    document.getElementById('histKpiPresentBar').style.width = `${Math.min(100, avgRate)}%`;
    document.getElementById('histKpiAbsentRate').textContent = `${absentRate}%`;

    if (!filteredClasses.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Không có lớp học phù hợp bộ lọc.</div>';
      return;
    }

    const circ = 113.1; // 2 * pi * 18
    grid.innerHTML = filteredClasses
      .map((cls, idx) => {
        const clsSessions = attendanceSessions.filter((s) => String(s.classId).toUpperCase() === String(cls.id).toUpperCase());
        const sesCount = clsSessions.length;
        const clsAvg = sesCount > 0
          ? Math.round((clsSessions.reduce((s, x) => s + Number(x.attendanceRate || 0), 0) / sesCount) * 10) / 10
          : 0;
        const dashOffset = circ - (circ * Math.min(100, clsAvg)) / 100;

        // Build 12-slot mini bar chart (real sessions oldest -> newest on left)
        const recent = clsSessions.slice(0, 12).reverse();
        const barsHtml = Array.from({ length: 12 })
          .map((_, bIdx) => {
            const ses = recent[bIdx];
            if (!ses) {
              return '<div class="hist-bar-slot"><div class="hist-bar empty"></div></div>';
            }
            const hPct = Math.max(18, Math.min(100, Math.round(Number(ses.attendanceRate || 0))));
            return `<div class="hist-bar-slot"><div class="hist-bar" style="height:${hPct}%;animation-delay:${bIdx * 35}ms" title="${escapeHtml(ses.sessionDate)}: ${ses.attendanceRate}%"></div></div>`;
          })
          .join('');

        const isSel = selectedHistoryClassId === cls.id ? 'selected' : '';
        return `
          <article class="hist-class-card ${isSel}" data-hist-class="${escapeHtml(cls.id)}" style="animation-delay:${idx * 65}ms">
            <div class="hist-card-top">
              <div>
                <div class="hist-card-code">${escapeHtml(cls.joinCode)}</div>
                <h3 class="hist-card-name">${escapeHtml(cls.className)}</h3>
                <div class="hist-card-schedule">${escapeHtml(cls.scheduleText || 'Chưa xếp lịch')} · ${escapeHtml(cls.roomText || 'Phòng học')}</div>
              </div>
              <div class="hist-ring-wrap">
                <svg viewBox="0 0 44 44" class="hist-ring-svg">
                  <circle cx="22" cy="22" r="18" class="hist-ring-bg" />
                  <circle cx="22" cy="22" r="18" class="hist-ring-fg" stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}" />
                </svg>
                <div class="hist-ring-text">${sesCount > 0 ? `${clsAvg}%` : '0%'}</div>
              </div>
            </div>

            <div class="hist-card-stats">
              <span>👥 ${Number(cls.totalStudents || 0)}/${Math.max(Number(cls.expectedTotal || 0), Number(cls.totalStudents || 0))} SV</span>
              <span>📅 ${sesCount} buổi</span>
            </div>

            <div class="hist-mini-bars">${barsHtml}</div>

            <div class="hist-card-footer">
              <span>XEM CÁC BUỔI</span>
              <span class="hist-card-arrow">→</span>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-hist-class]').forEach((card) => {
      card.addEventListener('click', () => {
        const cid = card.getAttribute('data-hist-class');
        openHistorySessionsPage(cid);
      });
    });
  }

  let hsFilter = 'all';
  let hsSort = 'newest';
  let selectedSessionId = null;

  function formatDateVi(iso) {
    if (!iso) return '--';
    const parts = String(iso).split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return iso;
  }

  function openHistorySessionsPage(classId) {
    selectedHistoryClassId = classId;
    selectedSessionId = null;
    hsFilter = 'all';
    document.querySelectorAll('[data-hs-filter]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-hs-filter') === 'all'));
    switchView('history-sessions');
    renderHistorySessions();
  }

  function renderHistorySessions() {
    const cls = allClasses.find((c) => c.id === selectedHistoryClassId);
    const grid = document.getElementById('historySessionsGrid');
    if (!grid || !selectedHistoryClassId) return;

    const code = cls ? cls.joinCode : selectedHistoryClassId;
    document.getElementById('hsBreadCode').textContent = code;
    document.getElementById('hsClassCode').textContent = code;
    document.getElementById('hsClassTitle').textContent = cls ? cls.className : selectedHistoryClassId;
    document.getElementById('hsClassMeta').innerHTML = `
      <span>📅 ${escapeHtml(cls?.scheduleText || 'Chưa xếp lịch')}</span>
      <span>·</span>
      <span>📍 ${escapeHtml(cls?.roomText || 'Phòng học')}</span>
      <span>·</span>
      <span>👥 ${Number(cls?.totalStudents || 0)}/${Math.max(Number(cls?.expectedTotal || 0), Number(cls?.totalStudents || 0))} SINH VIÊN</span>
    `;
    document.getElementById('hsRatingSem').textContent = cls?.semester || '';

    const rawSessions = attendanceSessions
      .filter((s) => String(s.classId).toUpperCase() === String(selectedHistoryClassId).toUpperCase());
    const count = rawSessions.length;

    let avgPresent = 0;
    let avgLate = 0;
    let avgAbsent = 0;
    if (count > 0) {
      let sumTot = 0;
      let sumP = 0;
      let sumL = 0;
      let sumA = 0;
      rawSessions.forEach((s) => {
        const tot = Number(s.totalStudents || 0) || (Number(s.presentCount || 0) + Number(s.lateCount || 0) + Number(s.absentCount || 0));
        sumTot += tot;
        sumP += Number(s.presentCount || 0);
        sumL += Number(s.lateCount || 0);
        sumA += Number(s.absentCount || 0);
      });
      if (sumTot > 0) {
        avgPresent = Math.round((sumP / sumTot) * 1000) / 10;
        avgLate = Math.round((sumL / sumTot) * 1000) / 10;
        avgAbsent = Math.round((sumA / sumTot) * 1000) / 10;
      } else {
        avgPresent = Math.round((rawSessions.reduce((a, b) => a + Number(b.attendanceRate || 0), 0) / count) * 10) / 10;
        avgAbsent = Math.max(0, Math.round((100 - avgPresent) * 10) / 10);
      }
    }

    document.getElementById('hsKpiDone').textContent = count;
    document.getElementById('hsKpiPresent').textContent = `${avgPresent}%`;
    document.getElementById('hsKpiPresentBar').style.width = `${Math.min(100, avgPresent)}%`;
    document.getElementById('hsKpiLate').textContent = `${avgLate}%`;
    document.getElementById('hsKpiAbsent').textContent = `${avgAbsent}%`;

    const circ = 113.1;
    document.getElementById('hsRatingRing').style.strokeDashoffset = circ - (circ * Math.min(100, avgPresent)) / 100;
    document.getElementById('hsRatingPct').textContent = `${avgPresent}%`;
    document.getElementById('hsRatingLabel').textContent =
      count === 0 ? 'Chưa có buổi' : avgPresent >= 85 ? 'Rất tốt' : avgPresent >= 65 ? 'Khá ổn định' : 'Cần cải thiện';

    document.getElementById('hsTabAll').textContent = `TẤT CẢ · ${count}`;

    // Assign sequential session number (oldest = Buổi 01)
    const chronological = [...rawSessions].reverse().map((s, i) => ({
      ...s,
      seqNum: i + 1,
      isLatest: i === rawSessions.length - 1,
    }));

    let list = chronological.filter((s) => {
      if (hsFilter === 'high') return Number(s.attendanceRate || 0) >= 80;
      return true;
    });

    if (hsSort === 'newest') list.sort((a, b) => b.seqNum - a.seqNum);
    else if (hsSort === 'oldest') list.sort((a, b) => a.seqNum - b.seqNum);
    else if (hsSort === 'rate_desc') list.sort((a, b) => Number(b.attendanceRate || 0) - Number(a.attendanceRate || 0));
    else if (hsSort === 'rate_asc') list.sort((a, b) => Number(a.attendanceRate || 0) - Number(b.attendanceRate || 0));

    if (!list.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Lớp này chưa có buổi điểm danh nào được lưu vào PostgreSQL. Hãy bấm "Mở điểm danh" và lưu buổi học đầu tiên!</div>';
      return;
    }

    grid.innerHTML = list
      .map((s, idx) => {
        const tot = Math.max(1, Number(s.totalStudents || 0) || (Number(s.presentCount || 0) + Number(s.lateCount || 0) + Number(s.absentCount || 0)));
        const pCnt = Number(s.presentCount || 0);
        const lCnt = Number(s.lateCount || 0);
        const aCnt = Number(s.absentCount || 0);
        const pPct = (pCnt / tot) * 100;
        const lPct = (lCnt / tot) * 100;
        const aPct = (aCnt / tot) * 100;
        const rate = Math.round(Number(s.attendanceRate || 0) * 10) / 10;
        const numStr = String(s.seqNum).padStart(2, '0');
        const isSel = selectedSessionId === s.id ? 'selected' : '';
        const latestTag = s.isLatest ? '<span class="hs-latest-badge">MỚI NHẤT</span>' : '';

        return `
          <article class="hs-session-card ${isSel}" data-hs-session="${escapeHtml(s.id)}" data-hs-seq="${s.seqNum}" style="animation-delay:${idx * 55}ms">
            <div class="hs-card-head">
              <div class="hs-session-num">
                <span>BUỔI ${numStr}</span>
                ${latestTag}
              </div>
              <div class="hs-card-head-right">
                <div class="hs-session-time">${escapeHtml(formatDateVi(s.sessionDate))} · ${escapeHtml(s.startedAt || '')} - ${escapeHtml(s.endedAt || '')}</div>
                <button type="button" class="hs-delete-btn" data-hs-delete="${escapeHtml(s.id)}" data-hs-label="Buổi #${numStr} (${escapeHtml(formatDateVi(s.sessionDate))})" title="Xóa dữ liệu buổi điểm danh này" aria-label="Xóa buổi điểm danh">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                    <path d="M10 11v6"></path>
                    <path d="M14 11v6"></path>
                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                  </svg>
                </button>
              </div>
            </div>

            <h3 class="hs-session-title">Buổi điểm danh #${numStr}</h3>

            <div class="hs-session-counts">
              <span class="hs-cnt-present">${pCnt} CÓ MẶT</span>
              <span class="hs-cnt-late">${lCnt} TRỄ</span>
              <span class="hs-cnt-absent">${aCnt} VẮNG</span>
            </div>

            <div class="hs-bar-row">
              <div class="hs-multi-bar">
                <div class="hs-seg-present" style="width:${pPct}%"></div>
                <div class="hs-seg-late" style="width:${lPct}%"></div>
                <div class="hs-seg-absent" style="width:${aPct}%"></div>
              </div>
              <span class="hs-bar-pct">${rate}%</span>
            </div>

            <div class="hs-card-cta">
              <span>XEM BẢNG ĐIỂM DANH</span>
              <span class="hist-card-arrow">→</span>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-hs-delete]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sid = btn.getAttribute('data-hs-delete');
        const label = btn.getAttribute('data-hs-label') || 'buổi điểm danh này';
        if (!sid) return;
        if (!window.confirm(`Bạn có chắc muốn xóa vĩnh viễn dữ liệu điểm danh của ${label}?`)) return;
        btn.disabled = true;
        btn.style.opacity = '0.45';
        postMsg({ action: 'history_session_delete', sessionId: sid });
      });
    });

    grid.querySelectorAll('[data-hs-session]').forEach((card) => {
      card.addEventListener('click', () => {
        const sid = card.getAttribute('data-hs-session');
        const seqNum = Number(card.getAttribute('data-hs-seq') || 1);
        selectedSessionId = sid;
        grid.querySelectorAll('.hs-session-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        openHistoryDetailPage(sid, seqNum);
      });
    });
  }

  window.onHistorySessionDeleted = function (res) {
    if (!res || !res.ok || !res.data?.success) {
      const detail = res?.data?.detail ? ` (${res.data.detail})` : '';
      showToast(`Không thể xóa buổi điểm danh${detail}.`, 'error');
      renderHistorySessions();
      return;
    }
    const deletedId = res.sessionId || res.data?.deletedId;
    if (deletedId) {
      attendanceSessions = (attendanceSessions || []).filter((s) => s.id !== deletedId);
      if (selectedSessionId === deletedId) selectedSessionId = null;
    }
    showToast('Đã xóa dữ liệu buổi điểm danh!');
    renderHistorySessions();
    postMsg({ action: 'dashboard_load_data' });
  };

  document.getElementById('btnBackToHistoryClasses')?.addEventListener('click', () => switchView('history'));
  document.getElementById('btnStep1Back')?.addEventListener('click', () => switchView('history'));
  document.querySelectorAll('[data-hs-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-hs-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      hsFilter = btn.getAttribute('data-hs-filter') || 'all';
      renderHistorySessions();
    });
  });
  document.getElementById('hsSortSelect')?.addEventListener('change', (e) => {
    hsSort = e.target.value || 'newest';
    renderHistorySessions();
  });

  // ── Lịch sử điểm danh — Bước 3: Bảng điểm danh chi tiết ──
  const hdState = {
    sessionId: null,
    seqNum: 1,
    detail: null,
    filter: 'all',
    search: '',
    sort: 'stt',
    page: 1,
    pageSize: 12,
  };

  function getHdInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'SV';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function parseConfidencePct(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const str = String(raw).replace('%', '').trim();
    const num = parseFloat(str);
    if (Number.isNaN(num)) return null;
    return num <= 1 ? Math.round(num * 1000) / 10 : Math.round(num * 10) / 10;
  }

  function openHistoryDetailPage(sessionId, seqNum) {
    hdState.sessionId = sessionId;
    hdState.seqNum = seqNum || 1;
    hdState.detail = null;
    hdState.filter = 'all';
    hdState.search = '';
    hdState.sort = 'stt';
    hdState.page = 1;

    const searchInput = document.getElementById('hdSearchInput');
    if (searchInput) searchInput.value = '';
    const sortSel = document.getElementById('hdSortSelect');
    if (sortSel) sortSel.value = 'stt';
    document.querySelectorAll('[data-hd-filter]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-hd-filter') === 'all');
    });

    const cls = (allClasses || []).find((c) => c.id === selectedHistoryClassId);
    const sessSummary = (attendanceSessions || []).find((s) => s.id === sessionId);
    const seqStr = String(hdState.seqNum).padStart(2, '0');
    const classCode = cls?.id || sessSummary?.classId || '—';
    const className = cls?.name || sessSummary?.className || '';
    const dateTxt = sessSummary ? formatDateVi(sessSummary.sessionDate) : '—';
    const timeTxt = sessSummary ? `${sessSummary.startedAt || '—'} - ${sessSummary.endedAt || '—'}` : '—';
    const roomTxt = cls?.room || '—';
    const totTxt = sessSummary?.totalStudents ?? '—';

    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setTxt('hdBreadCode', classCode);
    setTxt('hdBreadSession', `Buổi ${seqStr}`);
    setTxt('hdClassCode', classCode);
    setTxt('hdClassNameSub', className);
    setTxt('hdTitle', `Buổi ${seqStr} · ${className || classCode}`);
    setTxt('hdMeta', `${dateTxt} · ${timeTxt} · ${roomTxt} · ${totTxt} sinh viên`);

    const tbody = document.getElementById('hdTableBody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="hd-empty-cell">Đang tải dữ liệu điểm danh từ PostgreSQL...</td></tr>';
    }
    setTxt('hdPageInfo', 'Đang tải...');
    const pgBtns = document.getElementById('hdPageBtns');
    if (pgBtns) pgBtns.innerHTML = '';

    switchView('history-detail');
    postMsg({ action: 'history_session_detail', sessionId });
  }

  window.onHistorySessionDetail = function (res) {
    if (!res || !res.ok || !res.data) {
      showToast('Không thể tải chi tiết buổi điểm danh từ máy chủ.', 'error');
      const tbody = document.getElementById('hdTableBody');
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" class="hd-empty-cell">Không thể tải dữ liệu buổi điểm danh.</td></tr>';
      }
      return;
    }

    const d = res.data;
    hdState.detail = d;

    const seqStr = String(hdState.seqNum).padStart(2, '0');
    const cls = (allClasses || []).find((c) => c.id === (d.classId || selectedHistoryClassId));
    const roomTxt = cls?.room || '—';
    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };

    setTxt('hdBreadCode', d.classId || '—');
    setTxt('hdBreadSession', `Buổi ${seqStr}`);
    setTxt('hdClassCode', d.classId || '—');
    setTxt('hdClassNameSub', d.className || '');
    setTxt('hdTitle', `Buổi ${seqStr} · ${d.className || d.classId}`);
    setTxt(
      'hdMeta',
      `${formatDateVi(d.sessionDate)} · ${d.startedAt || '—'} - ${d.endedAt || '—'} · ${roomTxt} · ${d.totalStudents || 0} sinh viên`
    );

    const details = Array.isArray(d.details) ? d.details : [];
    const total = Number(d.totalStudents || details.length || 0);
    const present = Number(d.presentCount ?? details.filter((x) => x.status === 'present').length);
    const late = Number(d.lateCount ?? details.filter((x) => x.status === 'late').length);
    const absent = Number(d.absentCount ?? details.filter((x) => x.status === 'absent').length);
    const rate = total > 0 ? Math.round(((present + late) / total) * 1000) / 10 : Number(d.attendanceRate || 0);

    setTxt('hdKpiTotal', String(total));
    setTxt('hdKpiPresent', String(present));
    setTxt('hdKpiLate', String(late));
    setTxt('hdKpiAbsent', String(absent));
    setTxt('hdKpiRate', `${rate}%`);

    const presentPct = total > 0 ? Math.min(100, Math.round((present / total) * 1000) / 10) : 0;
    const presentBar = document.getElementById('hdKpiPresentBar');
    if (presentBar) presentBar.style.width = `${presentPct}%`;

    const ring = document.getElementById('hdRateRing');
    if (ring) {
      const circumference = 113.1;
      ring.style.strokeDashoffset = String(circumference * (1 - Math.min(100, Math.max(0, rate)) / 100));
    }

    setTxt('hdTabAll', `TẤT CẢ · ${details.length}`);
    setTxt('hdTabPresent', `CÓ MẶT · ${present}`);
    setTxt('hdTabLate', `ĐI TRỄ · ${late}`);
    setTxt('hdTabAbsent', `VẮNG · ${absent}`);

    hdState.page = 1;
    renderHistoryDetailTable();
  };

  function getFilteredSortedDetailRows() {
    const details = Array.isArray(hdState.detail?.details) ? [...hdState.detail.details] : [];
    const q = hdState.search.trim().toLowerCase();

    const filtered = details.filter((item) => {
      if (hdState.filter !== 'all' && item.status !== hdState.filter) return false;
      if (q) {
        const nameMatch = String(item.fullName || '').toLowerCase().includes(q);
        const idMatch = String(item.studentId || '').toLowerCase().includes(q);
        if (!nameMatch && !idMatch) return false;
      }
      return true;
    });

    if (hdState.sort === 'name') {
      filtered.sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || ''), 'vi'));
    } else if (hdState.sort === 'time') {
      filtered.sort((a, b) => {
        const ta = a.time || '99:99:99';
        const tb = b.time || '99:99:99';
        return ta.localeCompare(tb);
      });
    } else {
      filtered.sort((a, b) => Number(a.stt || 0) - Number(b.stt || 0));
    }
    return filtered;
  }

  function renderHistoryDetailTable() {
    const tbody = document.getElementById('hdTableBody');
    const pageInfo = document.getElementById('hdPageInfo');
    const pageBtns = document.getElementById('hdPageBtns');
    if (!tbody) return;

    const rows = getFilteredSortedDetailRows();
    const totalRows = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / hdState.pageSize));
    if (hdState.page > totalPages) hdState.page = totalPages;
    if (hdState.page < 1) hdState.page = 1;

    if (!totalRows) {
      tbody.innerHTML = '<tr><td colspan="8" class="hd-empty-cell">Không tìm thấy sinh viên phù hợp.</td></tr>';
      if (pageInfo) pageInfo.textContent = 'HIỂN THỊ 0 / 0';
      if (pageBtns) pageBtns.innerHTML = '';
      return;
    }

    const startIdx = (hdState.page - 1) * hdState.pageSize;
    const pageRows = rows.slice(startIdx, startIdx + hdState.pageSize);
    const endIdx = startIdx + pageRows.length;

    tbody.innerHTML = pageRows
      .map((item, idx) => {
        const sttStr = String(item.stt || startIdx + idx + 1).padStart(2, '0');
        const avatarHtml = item.avatar
          ? `<img class="hd-avatar" src="${escapeHtml(item.avatar)}" alt="" />`
          : `<div class="hd-avatar-fallback">${escapeHtml(getHdInitials(item.fullName))}</div>`;

        const timeDisplay = item.time ? escapeHtml(item.time) : '—';
        const timeCls = item.status === 'late' ? 'hd-time late' : 'hd-time';

        const isManual = String(item.device || '').toLowerCase().includes('thủ công');
        const methodText = item.status === 'absent' ? 'Chưa điểm danh' : item.device || 'Nhận diện khuôn mặt';
        const methodDotCls = item.status === 'absent' ? 'absent' : isManual ? 'manual' : 'ai';

        const confPct = parseConfidencePct(item.confidence);
        const confHtml =
          confPct !== null
            ? `<div class="hd-conf-wrap">
                 <span class="hd-conf-val">${confPct.toFixed(1)}%</span>
                 <div class="hd-conf-bar"><div class="hd-conf-fill" style="width:${Math.min(100, confPct)}%"></div></div>
               </div>`
            : `<div class="hd-conf-wrap"><span class="hd-conf-val muted">—</span><div class="hd-conf-bar"></div></div>`;

        const statusMap = {
          present: { cls: 'present', label: 'CÓ MẶT' },
          late: { cls: 'late', label: 'ĐI TRỄ' },
          absent: { cls: 'absent', label: 'VẮNG' },
        };
        const stMeta = statusMap[item.status] || statusMap.absent;
        const emoBadgeHtml = item.emotionIcon
          ? ` <span class="att-emotion-pill" title="Cảm xúc lúc điểm danh: ${escapeHtml(item.emotionLabel || '')} (${item.emotionScore || 0}%)">${item.emotionIcon} ${escapeHtml(item.emotionLabel || '')}</span>`
          : '';

        return `
          <tr class="hd-row" style="animation-delay:${idx * 28}ms">
            <td class="hd-stt">${sttStr}</td>
            <td>
              <div class="hd-student-cell">
                ${avatarHtml}
                <span class="hd-student-name">${escapeHtml(item.fullName || item.studentId)}</span>
              </div>
            </td>
            <td class="hd-mssv">${escapeHtml(item.studentId || '—')}</td>
            <td class="${timeCls}">${timeDisplay}</td>
            <td>
              <div class="hd-method">
                <span class="hd-method-dot ${methodDotCls}"></span>
                <span>${escapeHtml(methodText)}</span>${emoBadgeHtml}
              </div>
            </td>
            <td>${confHtml}</td>
            <td><span class="hd-status-badge ${stMeta.cls}">${stMeta.label}</span></td>
            <td class="hd-more">···</td>
          </tr>
        `;
      })
      .join('');

    if (pageInfo) {
      pageInfo.textContent = `HIỂN THỊ ${startIdx + 1}-${endIdx} / ${totalRows}`;
    }

    if (pageBtns) {
      const btns = [];
      btns.push(`<button type="button" class="hd-page-btn" data-hd-page="${hdState.page - 1}" ${hdState.page <= 1 ? 'disabled' : ''}>‹</button>`);
      for (let p = 1; p <= totalPages; p++) {
        btns.push(`<button type="button" class="hd-page-btn ${p === hdState.page ? 'active' : ''}" data-hd-page="${p}">${p}</button>`);
      }
      btns.push(`<button type="button" class="hd-page-btn" data-hd-page="${hdState.page + 1}" ${hdState.page >= totalPages ? 'disabled' : ''}>›</button>`);
      pageBtns.innerHTML = btns.join('');
      pageBtns.querySelectorAll('[data-hd-page]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = Number(b.getAttribute('data-hd-page'));
          if (!b.disabled && target >= 1 && target <= totalPages && target !== hdState.page) {
            hdState.page = target;
            renderHistoryDetailTable();
          }
        });
      });
    }
  }

  document.getElementById('btnBackToHistorySessions')?.addEventListener('click', () => switchView('history-sessions'));
  document.getElementById('btnHdStep1')?.addEventListener('click', () => switchView('history'));
  document.getElementById('btnHdStep2')?.addEventListener('click', () => switchView('history-sessions'));

  document.querySelectorAll('[data-hd-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-hd-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      hdState.filter = btn.getAttribute('data-hd-filter') || 'all';
      hdState.page = 1;
      renderHistoryDetailTable();
    });
  });

  document.getElementById('hdSearchInput')?.addEventListener('input', (e) => {
    hdState.search = e.target.value || '';
    hdState.page = 1;
    renderHistoryDetailTable();
  });

  document.getElementById('hdSortSelect')?.addEventListener('change', (e) => {
    hdState.sort = e.target.value || 'stt';
    hdState.page = 1;
    renderHistoryDetailTable();
  });

  document.getElementById('btnHdPrint')?.addEventListener('click', () => {
    window.print();
  });

  document.getElementById('btnHdExportCsv')?.addEventListener('click', () => {
    if (!hdState.detail || !Array.isArray(hdState.detail.details)) {
      showToast('Chưa có dữ liệu điểm danh để xuất.', 'error');
      return;
    }
    const headers = ['STT', 'MSSV', 'Họ và tên', 'Giờ vào', 'Phương thức', 'Độ tin cậy', 'Trạng thái'];
    const stLabel = { present: 'Có mặt', late: 'Đi trễ', absent: 'Vắng' };
    const escCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(escCsv).join(',')];
    hdState.detail.details.forEach((item, idx) => {
      const conf = parseConfidencePct(item.confidence);
      lines.push(
        [
          item.stt || idx + 1,
          item.studentId || '',
          item.fullName || '',
          item.time || '',
          item.device || '',
          conf !== null ? `${conf.toFixed(1)}%` : '',
          stLabel[item.status] || item.status || '',
        ]
          .map(escCsv)
          .join(',')
      );
    });
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diem_danh_${hdState.detail.classId || 'lop'}_buoi_${String(hdState.seqNum).padStart(2, '0')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file Excel (CSV) bảng điểm danh!');
  });

  // ===== DEDICATED CREATE CLASS PAGE =====
  function setFieldValidation(fieldId, errId, errorMsg) {
    const field = document.getElementById(fieldId);
    const errEl = document.getElementById(errId);
    if (field) {
      field.classList.remove('invalid', 'valid');
      if (errorMsg) field.classList.add('invalid');
      else field.classList.add('valid');
    }
    if (errEl) {
      errEl.textContent = errorMsg ? `⚠ ${errorMsg}` : '';
      errEl.classList.toggle('show', Boolean(errorMsg));
    }
    return !errorMsg;
  }

  function setCsvUploadError(errorMsg, isSuccess = false) {
    const zone = document.getElementById('csvDropZone');
    const errEl = document.getElementById('csvUploadError');
    if (zone) {
      zone.classList.remove('error', 'valid');
      if (errorMsg) zone.classList.add('error');
      else if (isSuccess) zone.classList.add('valid');
    }
    if (errEl) {
      errEl.textContent = errorMsg ? `⚠ ${errorMsg}` : '';
      errEl.classList.toggle('show', Boolean(errorMsg));
    }
  }

  function validateClassName(showValidState = true) {
    const raw = document.getElementById('inputClassName')?.value || '';
    const val = raw.trim();
    const sem = (document.getElementById('inputSemester')?.value || '').trim();
    let msg = '';

    const words = val.split(/\s+/).filter(Boolean);
    const vowelRegex = /[aeiouyàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/iu;
    const hasLongConsonantRun = /[bcdfghjklmnpqrstvwxz]{5,}/i.test(val);
    const hasRepeatedChar = /(.)\1{3,}/u.test(val);
    const hasGibberishWord = words.some((w) => w.replace(/[^a-zA-Z\p{L}]/gu, '').length >= 5 && !vowelRegex.test(w));

    if (!val) {
      msg = 'Vui lòng nhập tên lớp / môn học.';
    } else if (val.length < 4 || val.length > 80) {
      msg = 'Tên lớp phải từ 4 đến 80 ký tự.';
    } else if (!/^[\p{L}\p{N}\s\-_.()/+,:]+$/u.test(val)) {
      msg = 'Tên lớp chứa ký tự không hợp lệ (chỉ cho phép chữ, số, khoảng trắng và - _ . / ( ) + , :).';
    } else if (!/\p{L}.*\p{L}/u.test(val)) {
      msg = 'Tên lớp phải chứa ít nhất 2 chữ cái hợp lệ.';
    } else if (hasRepeatedChar || hasLongConsonantRun || hasGibberishWord || (words.length === 1 && val.length >= 16)) {
      msg = 'Tên lớp không hợp lệ hoặc có chuỗi ký tự vô nghĩa (VD đúng: CMU - CS 453 AGIS).';
    } else if (
      (allClasses || []).some(
        (c) =>
          String(c.className || '').trim().toLowerCase() === val.toLowerCase() &&
          String(c.semester || '').trim().toLowerCase() === sem.toLowerCase()
      )
    ) {
      msg = `Lớp "${val}" đã tồn tại trong học kỳ ${sem}.`;
    }

    if (!msg && !showValidState) {
      document.getElementById('fieldClassName')?.classList.remove('invalid', 'valid');
      const errEl = document.getElementById('errClassName');
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.remove('show');
      }
      return true;
    }
    return setFieldValidation('fieldClassName', 'errClassName', msg);
  }

  function validateJoinCode() {
    const val = (document.getElementById('inputJoinCode')?.value || '').trim().toUpperCase();
    let msg = '';
    if (!/^[A-Z0-9]{2,6}-[A-Z0-9]{3,6}$/.test(val)) {
      msg = 'Mã lớp không đúng định dạng (VD: WQ-A1B2).';
    } else if ((allClasses || []).some((c) => String(c.joinCode || '').toUpperCase() === val)) {
      msg = 'Mã lớp đã tồn tại, vui lòng bấm "Đổi mã khác".';
    }
    return setFieldValidation('fieldJoinCode', 'errJoinCode', msg);
  }

  function resetCreateClassValidation() {
    ['fieldClassName', 'fieldJoinCode'].forEach((id) => {
      document.getElementById(id)?.classList.remove('invalid', 'valid');
    });
    ['errClassName', 'errJoinCode'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = '';
        el.classList.remove('show');
      }
    });
    setCsvUploadError('');
    document.getElementById('createClassError').textContent = '';
  }

  function openCreateClassPage() {
    document.getElementById('createClassForm').reset();
    resetCreateClassValidation();
    document.getElementById('inputSemester').value = 'HK1 2025-2026';
    document.getElementById('fileProgressBox').style.display = 'none';
    generateJoinCode();
    importedStudents = [];
    importedRosterEntries = [];
    renderPreviewStudents();
    switchView('create-class');
    setTimeout(() => document.getElementById('inputClassName').focus(), 60);
  }

  function generateJoinCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    document.getElementById('inputJoinCode').value = `WQ-${suffix}`;
  }

  function classifyRosterTextWithAI(lines) {
    const sample = lines.slice(0, 20).join(' ').toLowerCase();
    const headerText = lines.slice(0, 5).join(' ').toLowerCase();
    const studentSignals = ['mssv', 'mã sv', 'ma sv', 'ma_sv', 'masv', 'studentid', 'student_id', 'mã sinh viên', 'họ tên', 'ho ten', 'sinh viên', 'student'];
    const sprintSignals = ['sprint', 'backlog', 'story point', 'assignee', 'jira', 'epic', 'scrum', 'user story', 'task'];
    const financeSignals = ['hóa đơn', 'doanh thu', 'chi phí', 'đơn giá', 'thành tiền', 'invoice', 'vat', 'thuế', 'lương'];
    const scheduleSignals = ['thời khóa biểu', 'lịch thi', 'phòng thi', 'ca thi', 'giám thị'];

    const sScore = studentSignals.filter((k) => headerText.includes(k)).length;
    if (sprintSignals.filter((k) => sample.includes(k)).length >= 2 && sScore === 0) {
      return 'AI nhận diện đây là file Quản lý Sprint / Công việc dự án, KHÔNG phải dữ liệu thông tin sinh viên!';
    }
    if (financeSignals.filter((k) => sample.includes(k)).length >= 2 && sScore === 0) {
      return 'AI nhận diện đây là file Tài chính / Hóa đơn, KHÔNG phải dữ liệu thông tin sinh viên!';
    }
    if (scheduleSignals.filter((k) => sample.includes(k)).length >= 2 && sScore === 0) {
      return 'AI nhận diện đây là file Thời khóa biểu / Lịch thi, KHÔNG phải danh sách sinh viên!';
    }
    return '';
  }

  function extractStudentIdsFromText(text) {
    const lines = String(text || '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return { ids: [], aiError: 'AI phát hiện file trống, không có dữ liệu.' };

    const aiClassifyErr = classifyRosterTextWithAI(lines);
    if (aiClassifyErr) return { ids: [], aiError: aiClassifyErr };

    const splitCols = (line) => line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
    const firstCols = splitCols(lines[0]).map((c) => c.toUpperCase());
    let mssvCol = firstCols.findIndex((c) => ['MSSV', 'MA_SV', 'MASV', 'STUDENTID', 'STUDENT_ID', 'MÃ SV', 'MA SV'].includes(c));
    const nameCol = firstCols.findIndex((c) => ['HỌ VÀ TÊN', 'HO VA TEN', 'HỌ TÊN', 'HO TEN', 'FULLNAME', 'FULL NAME', 'NAME'].includes(c));
    const emailCol = firstCols.findIndex((c) => ['EMAIL', 'MAIL', 'E-MAIL'].includes(c));
    const hasHeader = mssvCol !== -1 || firstCols.includes('STT');
    if (mssvCol === -1) {
      mssvCol = firstCols[0] === 'STT' && firstCols.length > 1 ? 1 : 0;
    }

    const startRow = hasHeader ? 1 : 0;
    const ids = [];
    const entries = [];
    const seen = new Set();
    for (let i = startRow; i < lines.length; i++) {
      const cols = splitCols(lines[i]);
      const val = (cols[mssvCol] || '').replace(/[\x00-\x1f\x7f]+/g, '').trim().toUpperCase();
      if (
        val &&
        !['MSSV', 'MA_SV', 'MASV', 'STUDENTID', 'STUDENT_ID', 'ID'].includes(val) &&
        /^[A-Z0-9-]{4,16}$/.test(val) &&
        (val.match(/\d/g) || []).length >= 3 &&
        !seen.has(val)
      ) {
        seen.add(val);
        ids.push(val);
        entries.push({
          studentId: val,
          fullName: nameCol >= 0 ? String(cols[nameCol] || '').trim() : '',
          email: emailCol >= 0 ? String(cols[emailCol] || '').trim() : ''
        });
      }
    }
    if (!ids.length) {
      return {
        ids: [],
        entries: [],
        aiError: 'AI phân tích dữ liệu cho thấy đây KHÔNG phải danh sách thông tin sinh viên (không tìm thấy cột MSSV hợp lệ).'
      };
    }
    return { ids, entries, aiError: '' };
  }

  function addIdsAndLookup(newIds) {
    if (!newIds.length) {
      showToast('Không tìm thấy MSSV hợp lệ để thêm.', 'error');
      return;
    }
    const existingSet = new Set(importedStudents.map((s) => s.id.toUpperCase()));
    const combined = [...importedStudents.map((s) => s.id)];
    newIds.forEach((id) => {
      if (!existingSet.has(id)) {
        existingSet.add(id);
        combined.push(id);
      }
    });
    postMsg({ action: 'students_lookup', studentIds: combined });
  }

  function renderPreviewStudents() {
    const validCount = importedStudents.filter((s) => s.exists).length;
    const totalFromFile = importedStudents.length;
    document.getElementById('validAssignCount').textContent = totalFromFile > 0 ? `${validCount}/${totalFromFile}` : '0';
  }

  function handleCsvFile(file) {
    if (!file) return;
    const box = document.getElementById('fileProgressBox');
    const fileInput = document.getElementById('csvFileInput');
    const lowerName = String(file.name || '').toLowerCase();
    const ext = lowerName.includes('.') ? lowerName.slice(lowerName.lastIndexOf('.')) : '';

    setCsvUploadError('');
    const failUpload = (msg) => {
      box.style.display = 'none';
      setCsvUploadError(msg);
      showToast(msg, 'error');
      if (fileInput) fileInput.value = '';
    };

    if (ext === '.xls') {
      failUpload('Định dạng .xls cũ không được hỗ trợ. Vui lòng dùng file .xlsx, .csv hoặc .txt.');
      return;
    }

    if (!['.xlsx', '.csv', '.txt'].includes(ext)) {
      failUpload(`Định dạng "${ext || 'không xác định'}" không hợp lệ! Chỉ chấp nhận file .xlsx, .csv hoặc .txt.`);
      return;
    }

    if (file.size === 0) {
      failUpload('File tải lên đang rỗng (0 KB). Vui lòng kiểm tra lại file danh sách.');
      return;
    }

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      failUpload('Dung lượng file vượt quá giới hạn 5 MB.');
      return;
    }

    box.style.display = 'block';
    document.getElementById('fpFileName').textContent = `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;

    if (ext === '.xlsx') {
      document.getElementById('fpStatus').textContent = 'ĐANG KIỂM TRA ĐỊNH DẠNG EXCEL...';
      const sigReader = new FileReader();
      sigReader.onload = (sigEv) => {
        const bytes = new Uint8Array(sigEv.target?.result || []);
        const isZipSignature =
          bytes.length >= 4 &&
          bytes[0] === 0x50 &&
          bytes[1] === 0x4b &&
          (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);

        if (!isZipSignature) {
          failUpload('File .xlsx không đúng cấu trúc Excel OpenXML (có thể bị hỏng hoặc bị đổi đuôi file).');
          return;
        }

        document.getElementById('fpStatus').textContent = 'AI ĐANG PHÂN TÍCH DỮ LIỆU EXCEL...';
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = String(ev.target?.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          postMsg({ action: 'parse_xlsx_students', base64 });
          if (fileInput) fileInput.value = '';
        };
        reader.readAsDataURL(file);
      };
      sigReader.readAsArrayBuffer(file.slice(0, 4));
      return;
    }

    document.getElementById('fpStatus').textContent = 'AI ĐANG PHÂN TÍCH DỮ LIỆU...';
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '');
      if (content.includes('\u0000')) {
        failUpload('File chứa dữ liệu nhị phân không hợp lệ. Vui lòng tải file văn bản .csv hoặc .txt.');
        return;
      }
      const { ids, entries, aiError } = extractStudentIdsFromText(content);
      if (aiError || !ids.length) {
        failUpload(aiError || 'AI không tìm thấy dữ liệu thông tin sinh viên hợp lệ trong file.');
        return;
      }
      importedRosterEntries = entries || [];
      setCsvUploadError('', true);
      document.getElementById('fpStatus').textContent = `✓ AI XÁC NHẬN DỮ LIỆU SINH VIÊN · ${ids.length} MSSV`;
      addIdsAndLookup(ids);
      if (fileInput) fileInput.value = '';
    };
    reader.readAsText(file, 'utf-8');
  }

  // Navigation switching
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.getAttribute('data-view'));
    });
  });

  // Topbar & Create Class Page events
  searchInput.addEventListener('input', renderClasses);
  document.getElementById('btnOpenCreateTop').addEventListener('click', openCreateClassPage);
  document.getElementById('btnBackToClasses').addEventListener('click', () => switchView('classes'));
  document.getElementById('btnCancelCreate').addEventListener('click', () => switchView('classes'));
  document.getElementById('btnGenJoinCode').addEventListener('click', generateJoinCode);

  const dropZone = document.getElementById('csvDropZone');
  const csvFileInput = document.getElementById('csvFileInput');
  document.getElementById('btnPickCsv').addEventListener('click', () => csvFileInput.click());
  csvFileInput.addEventListener('change', (e) => handleCsvFile(e.target.files?.[0]));
  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    handleCsvFile(e.dataTransfer?.files?.[0]);
  });

  document.getElementById('btnDownloadSampleCsv').addEventListener('click', () => {
    const sample = '\uFEFFMSSV\nSV-7142\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mau_danh_sach_sinhvien.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btnCloseStudentsModal').addEventListener('click', () => studentsModal.classList.remove('open'));
  document.getElementById('btnRefreshHistory').addEventListener('click', () => postMsg({ action: 'dashboard_load_data' }));
  document.getElementById('btnLogout').addEventListener('click', () => postMsg({ action: 'logout' }));
  document.getElementById('btnExit').addEventListener('click', () => postMsg({ action: 'exit_app' }));

  document.getElementById('inputClassName')?.addEventListener('input', () => validateClassName(true));
  document.getElementById('inputClassName')?.addEventListener('blur', () => validateClassName(true));
  document.getElementById('inputSemester')?.addEventListener('change', () => {
    if ((document.getElementById('inputClassName')?.value || '').trim()) validateClassName(true);
  });

  document.getElementById('createClassForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const okName = validateClassName(true);
    const okCode = validateJoinCode();
    const errBox = document.getElementById('createClassError');

    if (!okName || !okCode) {
      errBox.textContent = 'Vui lòng kiểm tra và sửa các trường nhập liệu chưa đúng định dạng.';
      showToast('Thông tin lớp học chưa hợp lệ.', 'error');
      if (!okName) document.getElementById('inputClassName')?.focus();
      return;
    }

    const className = document.getElementById('inputClassName').value.trim();
    const joinCode = document.getElementById('inputJoinCode').value.trim().toUpperCase();
    const semester = document.getElementById('inputSemester').value.trim();
    const scheduleText = document.getElementById('inputSchedule').value.trim();
    const roomText = document.getElementById('inputRoom').value.trim();

    if (!semester || !scheduleText || !roomText) {
      errBox.textContent = 'Vui lòng chọn đầy đủ Học kỳ, Lịch học và Phòng học.';
      showToast('Vui lòng chọn đầy đủ thông tin lớp học.', 'error');
      return;
    }

    const btn = document.getElementById('btnSubmitCreate');
    btn.disabled = true;
    btn.textContent = 'Đang lưu lên PostgreSQL...';
    errBox.textContent = '';

    const validIds = importedStudents.filter((s) => s.exists).map((s) => s.id);
    const expectedTotal = Math.max(importedStudents.length, importedRosterEntries.length, validIds.length);
    postMsg({
      action: 'class_create',
      className,
      joinCode,
      semester,
      scheduleText,
      roomText,
      studentIds: [],
      rosterEntries: importedRosterEntries,
      expectedTotal
    });
  });

  // CSV Export (UTF-8 BOM for Excel)
  function downloadCsv(filename, rows) {
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v || '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── XUẤT BÁO CÁO ĐIỂM DANH (FIGMA 1:1 + ANIMATIONS + POSTGRESQL) ──
  const expState = {
    classId: 'ALL',
    rangePreset: 'month',
    startDate: '',
    endDate: '',
    calBaseDate: new Date(),
    format: 'excel',
    isGenerating: false,
    recentReports: [],
  };

  function toIsoDate(d) {
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function applyExpRangePreset(preset) {
    const now = new Date();
    let start = new Date(now);
    let end = new Date(now);
    if (preset === 'week') {
      const day = now.getDay() || 7;
      start.setDate(now.getDate() - (day - 1));
      end = new Date(start);
      end.setDate(start.getDate() + 6);
    } else if (preset === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    } else if (preset === 'semester') {
      start = new Date(now.getFullYear(), now.getMonth() - 3, 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    } else {
      return;
    }
    expState.startDate = toIsoDate(start);
    expState.endDate = toIsoDate(end);
    expState.calBaseDate = new Date(start.getFullYear(), start.getMonth(), 1);
    const ds = document.getElementById('expDateStart');
    const de = document.getElementById('expDateEnd');
    if (ds) ds.value = expState.startDate;
    if (de) de.value = expState.endDate;
  }

  function loadRecentReports() {
    try {
      const raw = localStorage.getItem(`wq_recent_reports_${lecturerId}`);
      expState.recentReports = raw ? JSON.parse(raw) : [];
    } catch {
      expState.recentReports = [];
    }
  }

  function saveRecentReport(entry) {
    expState.recentReports = [entry, ...(expState.recentReports || [])].slice(0, 10);
    try {
      localStorage.setItem(`wq_recent_reports_${lecturerId}`, JSON.stringify(expState.recentReports));
    } catch {
      // ignore storage quota errors
    }
  }

  function getExpFilteredData() {
    const clsFilter = expState.classId;
    const sDate = expState.startDate || '0000-01-01';
    const eDate = expState.endDate || '9999-12-31';

    const sessions = (attendanceSessions || []).filter((s) => {
      if (clsFilter !== 'ALL' && s.classId !== clsFilter && s.joinCode !== clsFilter) return false;
      const sd = String(s.sessionDate || '').slice(0, 10);
      if (sd && (sd < sDate || sd > eDate)) return false;
      return true;
    });

    const logs = (attendanceLogs || []).filter((l) => {
      if (clsFilter !== 'ALL' && l.classId !== clsFilter) return false;
      const ld = String(l.timestamp || '').slice(0, 10);
      if (ld && /^\d{4}-\d{2}-\d{2}$/.test(ld) && (ld < sDate || ld > eDate)) return false;
      return true;
    });

    return { sessions, logs };
  }

  function triggerPreviewScan() {
    const frame = document.getElementById('expPaperFrame');
    if (!frame) return;
    frame.classList.remove('scanning');
    void frame.offsetWidth;
    frame.classList.add('scanning');
  }

  function renderExpCalendars() {
    const left = document.getElementById('expCalLeft');
    const right = document.getElementById('expCalRight');
    if (!left || !right) return;

    const sessionDates = new Set(
      (attendanceSessions || [])
        .filter((s) => expState.classId === 'ALL' || s.classId === expState.classId)
        .map((s) => String(s.sessionDate || '').slice(0, 10))
    );

    const renderOne = (container, year, month, showPrev, showNext) => {
      const monthNames = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
      const firstDay = new Date(year, month, 1).getDay();
      const offset = firstDay === 0 ? 6 : firstDay - 1;
      const daysInMonth = new Date(year, month + 1, 0).getDate();

      let cells = '';
      for (let i = 0; i < offset; i++) {
        cells += '<button type="button" class="exp-cal-day empty" disabled></button>';
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isEdge = iso === expState.startDate || iso === expState.endDate;
        const inRange = expState.startDate && expState.endDate && iso >= expState.startDate && iso <= expState.endDate;
        const hasSess = sessionDates.has(iso);
        const cls = ['exp-cal-day', inRange ? 'in-range' : '', isEdge ? 'edge' : '', hasSess ? 'has-session' : '']
          .filter(Boolean)
          .join(' ');
        cells += `<button type="button" class="${cls}" data-exp-calday="${iso}">${d}</button>`;
      }

      container.innerHTML = `
        <div class="exp-cal-header">
          ${showPrev ? '<button type="button" class="exp-cal-nav" id="expCalPrev">‹</button>' : '<span></span>'}
          <span>${monthNames[month]} · ${year}</span>
          ${showNext ? '<button type="button" class="exp-cal-nav" id="expCalNext">›</button>' : '<span></span>'}
        </div>
        <div class="exp-cal-weekdays">
          <span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span><span>T7</span><span>CN</span>
        </div>
        <div class="exp-cal-days">${cells}</div>
      `;
    };

    const y1 = expState.calBaseDate.getFullYear();
    const m1 = expState.calBaseDate.getMonth();
    const nextDt = new Date(y1, m1 + 1, 1);
    renderOne(left, y1, m1, true, false);
    renderOne(right, nextDt.getFullYear(), nextDt.getMonth(), false, true);

    document.getElementById('expCalPrev')?.addEventListener('click', () => {
      expState.calBaseDate = new Date(y1, m1 - 1, 1);
      renderExpCalendars();
    });
    document.getElementById('expCalNext')?.addEventListener('click', () => {
      expState.calBaseDate = new Date(y1, m1 + 1, 1);
      renderExpCalendars();
    });

    [left, right].forEach((box) => {
      box.querySelectorAll('[data-exp-calday]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.getAttribute('data-exp-calday');
          if (!picked) return;
          if (!expState.startDate || (expState.startDate && expState.endDate && expState.startDate !== expState.endDate)) {
            expState.startDate = picked;
            expState.endDate = picked;
          } else if (picked < expState.startDate) {
            expState.endDate = expState.startDate;
            expState.startDate = picked;
          } else {
            expState.endDate = picked;
          }
          expState.rangePreset = 'custom';
          document.querySelectorAll('[data-exp-range]').forEach((b) => {
            b.classList.toggle('active', b.getAttribute('data-exp-range') === 'custom');
          });
          const ds = document.getElementById('expDateStart');
          const de = document.getElementById('expDateEnd');
          if (ds) ds.value = expState.startDate;
          if (de) de.value = expState.endDate;
          renderExpCalendars();
          renderExpPreview(true);
        });
      });
    });
  }

  function renderExpPreview(withScan = false) {
    if (withScan) triggerPreviewScan();
    const { sessions, logs } = getExpFilteredData();

    const startD = expState.startDate ? new Date(expState.startDate) : null;
    const endD = expState.endDate ? new Date(expState.endDate) : null;
    const diffDays = startD && endD ? Math.max(1, Math.round((endD - startD) / 86400000) + 1) : 0;
    const summaryEl = document.getElementById('expRangeSummary');
    if (summaryEl) summaryEl.textContent = `${diffDays} NGÀY · ${sessions.length} BUỔI`;

    const clsObj = (allClasses || []).find((c) => c.id === expState.classId || c.joinCode === expState.classId);
    const titleEl = document.getElementById('expDocTitle');
    const metaEl = document.getElementById('expDocMeta');
    const badgeEl = document.getElementById('expDocFmtBadge');
    if (titleEl) titleEl.textContent = clsObj ? `BÁO CÁO · ${clsObj.className}` : 'BÁO CÁO ĐIỂM DANH TỔNG HỢP';
    if (metaEl) metaEl.textContent = `${formatDateVi(expState.startDate)} → ${formatDateVi(expState.endDate)}`;
    if (badgeEl) badgeEl.textContent = expState.format.toUpperCase();

    const tbody = document.getElementById('expPreviewBody');
    if (tbody) {
      if (sessions.length) {
        tbody.innerHTML = sessions
          .slice(0, 5)
          .map((s) => {
            const rate = Math.round(Number(s.attendanceRate || 0) * 10) / 10;
            return `
              <tr>
                <td><strong>${escapeHtml(s.classId || '—')}</strong></td>
                <td>${escapeHtml(formatDateVi(s.sessionDate))}</td>
                <td>${Number(s.presentCount || 0)}/${Number(s.totalStudents || 0)}</td>
                <td style="color:#0284c7;font-weight:700">${rate}%</td>
              </tr>
            `;
          })
          .join('');
      } else if (logs.length) {
        tbody.innerHTML = logs
          .slice(0, 5)
          .map((l) => `
            <tr>
              <td><strong>${escapeHtml(l.studentId || '—')}</strong></td>
              <td>${escapeHtml(String(l.timestamp || '').slice(0, 10))}</td>
              <td>${escapeHtml(l.classId || '—')}</td>
              <td style="color:#0284c7;font-weight:700">${escapeHtml(l.confidence || '—')}</td>
            </tr>
          `)
          .join('');
      } else {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:10px 0">Không có buổi điểm danh trong khoảng thời gian đã chọn.</td></tr>';
      }
    }

    const showChart = document.getElementById('expOptChart')?.checked !== false;
    const chartWrap = document.getElementById('expDocChartWrap');
    const barsEl = document.getElementById('expPreviewBars');
    if (chartWrap) chartWrap.style.display = showChart ? 'block' : 'none';
    if (barsEl && showChart) {
      const sample = sessions.slice(0, 8);
      if (sample.length) {
        barsEl.innerHTML = sample
          .map((s) => {
            const h = Math.max(8, Math.min(100, Number(s.attendanceRate || 0)));
            return `<div class="exp-doc-bar" style="height:${h}%" title="${escapeHtml(s.classId)} · ${h}%"></div>`;
          })
          .join('');
      } else {
        barsEl.innerHTML = '<div style="font-size:0.62rem;color:#64748b;margin:auto">Chưa có dữ liệu biểu đồ</div>';
      }
    }

    const showNotes = !!document.getElementById('expOptNotes')?.checked;
    const noteWrap = document.getElementById('expDocNoteWrap');
    if (noteWrap) noteWrap.style.display = showNotes ? 'block' : 'none';

    const avgRate = sessions.length
      ? Math.round((sessions.reduce((acc, s) => acc + Number(s.attendanceRate || 0), 0) / sessions.length) * 10) / 10
      : 0;

    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setTxt('expPrevSessions', String(sessions.length));
    setTxt('expPrevLogs', String(logs.length));
    setTxt('expPrevFormat', expState.format.toUpperCase());
    setTxt('expPrevRate', `${avgRate}%`);

    const approxRows = Math.max(1, sessions.length + logs.length);
    setTxt('expSizePdf', `~ ${Math.max(120, approxRows * 14)} KB`);
    setTxt('expSizeExcel', `~ ${Math.max(4, Math.ceil(approxRows * 0.45))} KB`);
    setTxt('expSizeCsv', `~ ${Math.max(3, Math.ceil(approxRows * 0.35))} KB`);
    setTxt('expSizeJson', `~ ${Math.max(6, Math.ceil(approxRows * 0.75))} KB`);
  }

  function renderRecentReports() {
    const tbody = document.getElementById('expRecentBody');
    if (!tbody) return;
    if (!expState.recentReports.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="hd-empty-cell">Chưa có báo cáo nào được xuất trong phiên làm việc này.</td></tr>';
      return;
    }
    tbody.innerHTML = expState.recentReports
      .map((r, idx) => `
        <tr class="hd-row" style="animation-delay:${idx * 35}ms">
          <td><strong>${escapeHtml(r.filename)}</strong></td>
          <td><span class="hd-status-badge present">${escapeHtml(r.format.toUpperCase())}</span></td>
          <td class="hd-mssv">${Number(r.records || 0)} bản ghi</td>
          <td class="hd-time">${escapeHtml(r.createdAt)}</td>
          <td style="text-align:right">
            <button type="button" class="btn-secondary" style="padding:5px 12px;font-size:0.74rem" data-exp-redownload="${idx}">⬇ Tải lại</button>
          </td>
        </tr>
      `)
      .join('');

    tbody.querySelectorAll('[data-exp-redownload]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-exp-redownload'));
        const item = expState.recentReports[idx];
        if (!item) return;
        if (item.format === 'pdf') {
          window.print();
          return;
        }
        const blob = new Blob([item.content], { type: item.mime || 'text/plain;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = item.filename;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`Đã tải lại ${item.filename}`);
      });
    });
  }

  function renderExportPage() {
    if (!expState.startDate || !expState.endDate) {
      applyExpRangePreset(expState.rangePreset);
    }
    loadRecentReports();

    const totalSessions = (attendanceSessions || []).length;
    const totalStudents = (allClasses || []).reduce((sum, c) => sum + (Number(c.totalStudents) || 0), 0);
    const avgRate = totalSessions
      ? Math.round(((attendanceSessions || []).reduce((s, x) => s + Number(x.attendanceRate || 0), 0) / totalSessions) * 10) / 10
      : 0;

    const kpiSess = document.getElementById('expKpiSessions');
    const kpiStu = document.getElementById('expKpiStudents');
    const kpiRate = document.getElementById('expKpiRate');
    if (kpiSess) animateValue(kpiSess, totalSessions);
    if (kpiStu) animateValue(kpiStu, totalStudents);
    if (kpiRate) kpiRate.textContent = `${avgRate}%`;

    const sel = document.getElementById('expClassSelect');
    const chips = document.getElementById('expClassChips');
    if (sel) {
      const prev = expState.classId;
      sel.innerHTML =
        '<option value="ALL">Tất cả lớp học phần (' + (allClasses || []).length + ' lớp)</option>' +
        (allClasses || [])
          .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.joinCode)} · ${escapeHtml(c.className)} (${Number(c.totalStudents || 0)} SV)</option>`)
          .join('');
      sel.value = prev;
    }
    if (chips) {
      const list = [{ id: 'ALL', label: 'Tất cả lớp' }].concat(
        (allClasses || []).map((c) => ({ id: c.id, label: `${c.joinCode} · ${c.className}` }))
      );
      chips.innerHTML = list
        .map((c) => `<button type="button" class="exp-chip ${expState.classId === c.id ? 'active' : ''}" data-exp-chip="${escapeHtml(c.id)}">${expState.classId === c.id ? '✓ ' : ''}${escapeHtml(c.label)}</button>`)
        .join('');

      chips.querySelectorAll('[data-exp-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          expState.classId = btn.getAttribute('data-exp-chip') || 'ALL';
          if (sel) sel.value = expState.classId;
          renderExportPage();
          triggerPreviewScan();
        });
      });
    }

    renderExpCalendars();
    renderExpPreview(false);
    renderRecentReports();
  }

  function appendExpLog(tag, msg, ok = false) {
    const body = document.getElementById('expTerminalLog');
    if (!body) return;
    const line = document.createElement('div');
    line.className = `exp-log-line${ok ? ' ok' : ''}`;
    line.innerHTML = `<span class="log-ts">[${escapeHtml(tag)}]</span> ${escapeHtml(msg)}`;
    body.appendChild(line);
    body.scrollTop = body.scrollHeight;
  }

  function buildExportFilePayload() {
    const { sessions, logs } = getExpFilteredData();
    const incStudents = document.getElementById('expOptStudents')?.checked !== false;
    const incStatus = document.getElementById('expOptStatus')?.checked !== false;
    const incConf = document.getElementById('expOptConfidence')?.checked !== false;
    const incSessions = document.getElementById('expOptSessions')?.checked !== false;

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const clsTag = expState.classId === 'ALL' ? 'TatCaLop' : expState.classId;

    if (expState.format === 'json') {
      const payload = {
        generatedAt: new Date().toISOString(),
        lecturerId,
        classFilter: expState.classId,
        dateRange: { start: expState.startDate, end: expState.endDate },
        sessions: incSessions ? sessions : [],
        logs: incStudents ? logs : [],
      };
      return {
        filename: `BaoCaoDiemDanh_${clsTag}_${stamp}.json`,
        mime: 'application/json;charset=utf-8;',
        content: JSON.stringify(payload, null, 2),
        records: sessions.length + logs.length,
      };
    }

    const headers = ['Loai', 'Ma lop'];
    if (incSessions) headers.push('Ngay', 'Khung gio');
    if (incStudents) headers.push('MSSV', 'Ho ten');
    if (incStatus) headers.push('Trang thai / Ty le');
    if (incConf) headers.push('Do khop / Ghi nhan');

    const rows = [headers];
    if (incSessions) {
      sessions.forEach((s) => {
        const row = ['Buoi diem danh', s.classId || ''];
        row.push(String(s.sessionDate || '').slice(0, 10), `${s.startedAt || ''} - ${s.endedAt || ''}`);
        if (incStudents) row.push(`${s.totalStudents || 0} SV`, s.className || '');
        if (incStatus) row.push(`Co mat: ${s.presentCount || 0} | Tre: ${s.lateCount || 0} | Vang: ${s.absentCount || 0} (${s.attendanceRate || 0}%)`);
        if (incConf) row.push('PostgreSQL Session');
        rows.push(row);
      });
    }
    if (incStudents) {
      logs.forEach((l) => {
        const row = ['Chi tiet quet AI', l.classId || ''];
        if (incSessions) row.push(String(l.timestamp || '').slice(0, 10), String(l.timestamp || '').slice(11, 19));
        row.push(l.studentId || '', l.studentName || '');
        if (incStatus) row.push('Có mặt');
        if (incConf) row.push(l.confidence || '—');
        rows.push(row);
      });
    }

    const csvText = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const ext = expState.format === 'pdf' ? 'pdf' : 'csv';
    return {
      filename: `BaoCaoDiemDanh_${clsTag}_${stamp}.${ext}`,
      mime: 'text/csv;charset=utf-8;',
      content: csvText,
      records: Math.max(0, rows.length - 1),
    };
  }

  function runExportPipeline() {
    if (expState.isGenerating) return;
    expState.isGenerating = true;

    const btn = document.getElementById('btnExpGenerate');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ ĐANG XUẤT BÁO CÁO...';
    }

    const statusEl = document.getElementById('expPipelineStatus');
    const pctEl = document.getElementById('expPipelinePct');
    const fillEl = document.getElementById('expProgressFill');
    const termBody = document.getElementById('expTerminalLog');
    if (termBody) termBody.innerHTML = '';

    const setStep = (stepIdx, pct, statusText) => {
      if (statusEl) statusEl.textContent = statusText;
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (fillEl) fillEl.style.width = `${pct}%`;
      document.querySelectorAll('[data-exp-pstep]').forEach((el) => {
        const n = Number(el.getAttribute('data-exp-pstep'));
        el.classList.toggle('done', n < stepIdx);
        el.classList.toggle('active', n === stepIdx);
      });
    };

    const payload = buildExportFilePayload();
    setStep(1, 22, 'Đang thu thập dữ liệu PostgreSQL...');
    appendExpLog('STEP 1', `Truy vấn dữ liệu lớp=${expState.classId}, khoảng ${expState.startDate} → ${expState.endDate}`);

    setTimeout(() => {
      setStep(2, 52, 'Đang phân tích & chuẩn hóa bản ghi...');
      appendExpLog('STEP 2', `Đã tổng hợp ${payload.records} bản ghi hợp lệ.`, true);
    }, 280);

    setTimeout(() => {
      setStep(3, 78, 'Đang dựng bảng & biểu đồ chuyên cần...');
      appendExpLog('STEP 3', `Áp dụng định dạng ${expState.format.toUpperCase()}...`);
    }, 560);

    setTimeout(() => {
      setStep(4, 100, 'Hoàn tất xuất báo cáo!');
      document.querySelectorAll('[data-exp-pstep]').forEach((el) => {
        el.classList.remove('active');
        el.classList.add('done');
      });

      if (expState.format === 'pdf') {
        appendExpLog('DONE', `Mở hộp thoại in / xuất PDF: ${payload.filename}`, true);
        window.print();
      } else {
        const blob = new Blob([payload.content], { type: payload.mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = payload.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        appendExpLog('DONE', `Đã tải xuống ${payload.filename} (${payload.records} bản ghi).`, true);
      }

      saveRecentReport({
        filename: payload.filename,
        format: expState.format,
        records: payload.records,
        createdAt: new Date().toLocaleString('vi-VN'),
        mime: payload.mime,
        content: payload.content,
      });
      renderRecentReports();
      showToast(`Đã xuất báo cáo ${payload.filename}!`);

      expState.isGenerating = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '⬇ XUẤT BÁO CÁO NGAY';
      }
    }, 880);
  }

  document.getElementById('expClassSelect')?.addEventListener('change', (e) => {
    expState.classId = e.target.value || 'ALL';
    renderExportPage();
    triggerPreviewScan();
  });

  document.querySelectorAll('[data-exp-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-exp-range') || 'month';
      expState.rangePreset = preset;
      document.querySelectorAll('[data-exp-range]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyExpRangePreset(preset);
      renderExpCalendars();
      renderExpPreview(true);
    });
  });

  ['expDateStart', 'expDateEnd'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => {
      expState.startDate = document.getElementById('expDateStart')?.value || '';
      expState.endDate = document.getElementById('expDateEnd')?.value || '';
      expState.rangePreset = 'custom';
      document.querySelectorAll('[data-exp-range]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-exp-range') === 'custom');
      });
      renderExpCalendars();
      renderExpPreview(true);
    });
  });

  document.querySelectorAll('[data-exp-format]').forEach((card) => {
    card.addEventListener('click', () => {
      expState.format = card.getAttribute('data-exp-format') || 'excel';
      document.querySelectorAll('[data-exp-format]').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      renderExpPreview(true);
    });
  });

  ['expOptStudents', 'expOptStatus', 'expOptConfidence', 'expOptSessions', 'expOptChart', 'expOptNotes'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => renderExpPreview(true));
  });

  document.getElementById('btnExpGenerate')?.addEventListener('click', runExportPipeline);
  document.getElementById('btnExpPrintPreview')?.addEventListener('click', () => window.print());
  document.getElementById('btnExpClearRecent')?.addEventListener('click', () => {
    expState.recentReports = [];
    try {
      localStorage.removeItem(`wq_recent_reports_${lecturerId}`);
    } catch {
      // ignore
    }
    renderRecentReports();
    showToast('Đã xóa lịch sử báo cáo gần đây.');
  });

  // Callbacks from C# MainForm.cs
  window.onDashboardData = function (res) {
    allClasses = Array.isArray(res?.classes) ? res.classes : [];
    attendanceLogs = Array.isArray(res?.attendance?.logs) ? res.attendance.logs : [];
    attendanceSessions = Array.isArray(res?.sessions) ? res.sessions : [];
    todaySessions = Number(res?.attendance?.todaySessions || 0);

    const totalStudents = allClasses.reduce((sum, c) => sum + (Number(c.totalStudents) || 0), 0);
    animateValue(document.getElementById('kpiTotalClasses'), allClasses.length);
    animateValue(document.getElementById('kpiTotalStudents'), totalStudents);
    animateValue(document.getElementById('kpiTodaySessions'), todaySessions);

    renderClasses();
    renderHistory();
    renderExportPage();
  };

  window.onStudentsLookup = function (res) {
    if (!res?.ok || !Array.isArray(res?.data)) {
      const detail = res?.data?.detail ? ` (${res.data.detail})` : '';
      const msg = `Không thể đọc danh sách sinh viên từ file${detail}.`;
      const box = document.getElementById('fileProgressBox');
      if (box) box.style.display = 'none';
      importedRosterEntries = [];
      setCsvUploadError(msg);
      showToast(msg, 'error');
      return;
    }
    if (Array.isArray(res?.rosterEntries) && res.rosterEntries.length) {
      importedRosterEntries = res.rosterEntries;
    }
    importedStudents = res.data;
    const validDbCount = importedStudents.filter((s) => s.exists).length;
    if (!importedStudents.length || validDbCount === 0) {
      const msg = `File không khớp sinh viên nào trong PostgreSQL (0/${importedStudents.length} MSSV hợp lệ). Vui lòng chọn đúng file danh sách sinh viên!`;
      const box = document.getElementById('fileProgressBox');
      if (box) box.style.display = 'none';
      importedStudents = [];
      setCsvUploadError(msg);
      showToast(msg, 'error');
      renderPreviewStudents();
      return;
    }
    setCsvUploadError('', true);
    const totalRead = importedStudents.length;
    const pendingCount = Math.max(0, totalRead - validDbCount);
    document.getElementById('fpStatus').textContent = `✓ AI ĐÃ ĐỌC ${totalRead} MSSV · ${validDbCount} ĐÃ CÓ TK · ${pendingCount} CHỜ JOIN`;
    renderPreviewStudents();
    showToast(`AI đã đọc đủ ${totalRead} MSSV (${validDbCount} đã có tài khoản, ${pendingCount} chờ sinh viên tự join).`);
  };

  window.onClassCreated = function (res) {
    const btn = document.getElementById('btnSubmitCreate');
    btn.disabled = false;
    btn.textContent = 'Tạo lớp học & Lưu danh sách SV →';

    if (!res?.ok) {
      document.getElementById('createClassError').textContent = res?.data?.detail || 'Không thể tạo lớp học.';
      return;
    }

    const created = res.data;
    allClasses = [created, ...allClasses];
    const totalStudents = allClasses.reduce((sum, c) => sum + (Number(c.totalStudents) || 0), 0);
    animateValue(document.getElementById('kpiTotalClasses'), allClasses.length);
    animateValue(document.getElementById('kpiTotalStudents'), totalStudents);
    renderClasses();
    switchView('classes');
    showToast(`Đã tạo lớp "${created.className}" (${created.joinCode}) với ${created.totalStudents || 0} sinh viên!`);
  };

  window.onClassDeleted = function (res) {
    if (!res?.ok) {
      showToast(res?.data?.detail || 'Không thể xóa lớp học.', 'error');
      return;
    }
    allClasses = allClasses.filter((c) => c.id !== res.classId);
    const totalStudents = allClasses.reduce((sum, c) => sum + (Number(c.totalStudents) || 0), 0);
    animateValue(document.getElementById('kpiTotalClasses'), allClasses.length);
    animateValue(document.getElementById('kpiTotalStudents'), totalStudents);
    renderClasses();
    showToast('Đã xóa lớp học khỏi PostgreSQL.');
  };

  window.onClassStudents = function (res) {
    const container = document.getElementById('studentsModalBody');
    const list = Array.isArray(res?.data) ? res.data : [];
    if (!list.length) {
      container.innerHTML = '<div style="color:#64748b;padding:24px;text-align:center">Chưa có sinh viên nào tham gia lớp này. Hãy gửi mã lớp cho sinh viên nhập trên Website!</div>';
      return;
    }
    container.innerHTML = list
      .map(
        (st) => `
        <div class="student-row">
          <div>
            <div style="font-weight:700;color:#f8fafc">${escapeHtml(st.fullName)}</div>
            <div style="font-family:var(--font-mono);font-size:0.74rem;color:#64748b">${escapeHtml(st.id)} · ${escapeHtml(st.email)}</div>
          </div>
          <span class="${st.embeddingCreated ? 'student-badge-ok' : 'student-badge-no'}">
            ${st.embeddingCreated ? '✓ Đã đăng ký khuôn mặt' : 'Chưa có khuôn mặt'}
          </span>
        </div>
      `
      )
      .join('');
  };

  // =========================================================
  // LIVE AI ATTENDANCE CONTROLLER (ULTRA-FAST <0.1S + EMOTION AI)
  // =========================================================
  const EMOTION_META = {
    happy: { key: 'happy', icon: '😄', label: 'Vui vẻ', color: '#34d399' },
    neutral: { key: 'neutral', icon: '😐', label: 'Bình thường', color: '#38bdf8' },
    surprised: { key: 'surprised', icon: '😮', label: 'Ngạc nhiên', color: '#fbbf24' },
    sad: { key: 'sad', icon: '😢', label: 'Buồn', color: '#60a5fa' },
    angry: { key: 'angry', icon: '😠', label: 'Tức giận', color: '#f87171' },
    fearful: { key: 'fearful', icon: '😨', label: 'Lo lắng', color: '#c084fc' },
    disgusted: { key: 'disgusted', icon: '🤢', label: 'Khó chịu', color: '#a3e635' },
  };

  function parseTopEmotion(expressions) {
    if (!expressions || typeof expressions !== 'object') {
      return { ...EMOTION_META.neutral, score: 0 };
    }
    let bestKey = 'neutral';
    let bestVal = -1;
    for (const key of Object.keys(EMOTION_META)) {
      const v = Number(expressions[key] || 0);
      if (v > bestVal) {
        bestVal = v;
        bestKey = key;
      }
    }
    const meta = EMOTION_META[bestKey] || EMOTION_META.neutral;
    return {
      ...meta,
      score: Math.round(Math.max(0, Math.min(1, bestVal)) * 100),
    };
  }

  function updateEmotionHud(emotion) {
    const badge = document.getElementById('attLiveEmotionBadge');
    const iconEl = document.getElementById('attLiveEmotionIcon');
    const textEl = document.getElementById('attLiveEmotionText');
    const dock = document.getElementById('attEmotionDock');
    if (emotion && emotion.score > 0) {
      if (badge) badge.classList.add('active');
      if (iconEl) iconEl.textContent = emotion.icon;
      if (textEl) textEl.textContent = `${emotion.label} · ${emotion.score}%`;
      if (dock) {
        dock.querySelectorAll('.emo-chip').forEach((chip) => {
          chip.classList.toggle('active', chip.getAttribute('data-emo') === emotion.key);
        });
      }
    } else {
      if (badge) badge.classList.remove('active');
      if (iconEl) iconEl.textContent = '😐';
      if (textEl) textEl.textContent = 'Cảm xúc: Đang quét...';
      if (dock) {
        dock.querySelectorAll('.emo-chip').forEach((chip) => chip.classList.remove('active'));
      }
    }
  }

  const attState = {
    classId: null,
    classObj: null,
    students: [],
    statusMap: new Map(), // UPPER(id) -> { status: 'present'|'late'|'absent', time: 'HH:MM:SS', confidence: 99.2, emotion }
    justCheckedId: null,
    filter: 'all',
    mode: 'auto', // 'auto' | 'manual'
    scanning: false,
    paused: false,
    modelsLoaded: false,
    faceMatcher: null,
    descriptorMeta: new Map(), // UPPER(id) -> { fullName, avatar }
    stream: null,
    devices: [],
    deviceIndex: 0,
    clockTimer: null,
    scanTimer: null,
    scanRafId: null,
    inFlightIds: new Set(),
    popupTimer: null,
    consecutiveMisses: 0,
  };

  function todayIsoLocal() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function startAttClock() {
    if (attState.clockTimer) clearInterval(attState.clockTimer);
    const days = ['CHỦ NHẬT', 'THỨ HAI', 'THỨ BA', 'THỨ TƯ', 'THỨ NĂM', 'THỨ SÁU', 'THỨ BẢY'];
    const tick = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      document.getElementById('attLiveClock').textContent = `${hh}:${mm}:${ss}`;
      const dd = String(now.getDate()).padStart(2, '0');
      const mo = String(now.getMonth() + 1).padStart(2, '0');
      document.getElementById('attLiveDate').textContent = `${days[now.getDay()]} · ${dd}/${mo}/${now.getFullYear()}`;
    };
    tick();
    attState.clockTimer = setInterval(tick, 1000);
  }

  function stopAttCamera() {
    if (attState.scanTimer) {
      clearInterval(attState.scanTimer);
      attState.scanTimer = null;
    }
    if (attState.scanRafId) {
      cancelAnimationFrame(attState.scanRafId);
      attState.scanRafId = null;
    }
    if (attState.stream) {
      attState.stream.getTracks().forEach((t) => t.stop());
      attState.stream = null;
    }
    const video = document.getElementById('attVideo');
    if (video) video.srcObject = null;
    const canvas = document.getElementById('attOverlayCanvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx && ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    attState.scanning = false;
    updateEmotionHud(null);
    document.getElementById('attCameraShell')?.classList.remove('scanning');
  }

  async function ensureFaceModels() {
    if (attState.modelsLoaded) return true;
    if (typeof faceapi === 'undefined') {
      document.getElementById('attCamPlaceholderText').textContent = 'Không tải được thư viện nhận diện khuôn mặt.';
      return false;
    }
    const modelUrl = 'https://app.whitequeen.local/models';
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelUrl),
      faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
      faceapi.nets.faceExpressionNet.loadFromUri(modelUrl),
    ]);
    try {
      const warmOpts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.25 });
      await faceapi.detectAllFaces(attCropCanvas, warmOpts).withFaceLandmarks(true).withFaceExpressions();
      await faceapi.computeFaceDescriptor(attCropCanvas);
    } catch {
      // Ignore warm-up errors
    }
    attState.modelsLoaded = true;
    return true;
  }

  async function startAttCamera() {
    const ph = document.getElementById('attCamPlaceholder');
    const phText = document.getElementById('attCamPlaceholderText');
    ph.classList.remove('hidden');
    phText.textContent = 'Đang khởi tạo AI Camera & tải mô hình nhận diện...';

    try {
      await ensureFaceModels();
      if (navigator.mediaDevices?.enumerateDevices) {
        const all = await navigator.mediaDevices.enumerateDevices();
        attState.devices = all.filter((d) => d.kind === 'videoinput');
      }
      if (attState.stream) {
        attState.stream.getTracks().forEach((t) => t.stop());
      }
      const chosen = attState.devices[attState.deviceIndex];
      const videoConstraints = chosen?.deviceId
        ? { deviceId: { exact: chosen.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 } };

      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
      attState.stream = stream;
      const video = document.getElementById('attVideo');
      video.srcObject = stream;
      await video.play();
      ph.classList.add('hidden');
      document.getElementById('attRecText').textContent = `REC CAM_0${attState.deviceIndex + 1} · HD · 30FPS`;
      setAttScanning(true);
    } catch (err) {
      ph.classList.remove('hidden');
      phText.textContent = `Không mở được camera (${err?.message || 'Chưa cấp quyền'}). Bạn vẫn có thể điểm danh Thủ công.`;
      setAttScanning(false);
    }
  }

  function scheduleNextAttTick() {
    if (!attState.scanning) return;
    if (attState.scanRafId) cancelAnimationFrame(attState.scanRafId);
    attState.scanRafId = requestAnimationFrame(async () => {
      attState.scanRafId = null;
      await runFaceScanTick();
      if (attState.scanning) scheduleNextAttTick();
    });
  }

  function setAttScanning(active) {
    attState.scanning = active && !attState.paused;
    const shell = document.getElementById('attCameraShell');
    const pill = document.getElementById('attCamStatusPill');
    const pillText = document.getElementById('attCamStatusText');
    const btnMain = document.getElementById('btnAttStartStop');
    const btnPause = document.getElementById('btnAttPause');

    if (attState.scanning) {
      shell.classList.add('scanning');
      pill.classList.remove('paused');
      pillText.textContent = 'AI QUÉT SIÊU TỐC (<0.1S)';
      btnMain.textContent = '⏹ Dừng quét';
      btnPause.textContent = '⏸ Tạm dừng';
      attState.consecutiveMisses = 0;
      scheduleNextAttTick();
    } else {
      shell.classList.remove('scanning');
      pill.classList.add('paused');
      pillText.textContent = attState.paused ? 'ĐÃ TẠM DỪNG' : 'CAMERA SẴN SÀNG';
      btnMain.textContent = '▶ Bắt đầu điểm danh';
      btnPause.textContent = attState.paused ? '▶ Tiếp tục' : '⏸ Tạm dừng';
      if (attState.scanTimer) {
        clearInterval(attState.scanTimer);
        attState.scanTimer = null;
      }
      if (attState.scanRafId) {
        cancelAnimationFrame(attState.scanRafId);
        attState.scanRafId = null;
      }
      updateEmotionHud(null);
      const canvas = document.getElementById('attOverlayCanvas');
      const ctx = canvas?.getContext('2d');
      ctx && ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function drawHudFaceBox(ctx, box, styleType, title, subtitle) {
    const colors = {
      matched: { stroke: '#22c55e', bg: 'rgba(16, 185, 129, 0.92)', text: '#052e16' },
      scanning: { stroke: '#22d3ee', bg: 'rgba(8, 145, 178, 0.88)', text: '#ecfeff' },
      unknown: { stroke: '#f59e0b', bg: 'rgba(180, 83, 9, 0.88)', text: '#fffbeb' },
    };
    const c = colors[styleType] || colors.scanning;
    const { x, y, width, height } = box;
    const len = Math.max(12, Math.min(24, width * 0.2));

    ctx.save();
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.45;
    ctx.strokeRect(x, y, width, height);

    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.8;
    ctx.shadowColor = c.stroke;
    ctx.shadowBlur = 10;

    // 4 corners
    ctx.beginPath();
    ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
    ctx.moveTo(x + width - len, y); ctx.lineTo(x + width, y); ctx.lineTo(x + width, y + len);
    ctx.moveTo(x, y + height - len); ctx.lineTo(x, y + height); ctx.lineTo(x + len, y + height);
    ctx.moveTo(x + width - len, y + height); ctx.lineTo(x + width, y + height); ctx.lineTo(x + width, y + height - len);
    ctx.stroke();

    // Floating tag above face
    ctx.shadowBlur = 0;
    ctx.font = '700 12px "Segoe UI", sans-serif';
    const w1 = ctx.measureText(title).width;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const w2 = ctx.measureText(subtitle).width;
    const tagW = Math.max(w1, w2) + 18;
    const tagH = 34;
    const tagX = Math.max(4, x);
    const tagY = Math.max(4, y - tagH - 6);

    ctx.fillStyle = c.bg;
    ctx.fillRect(tagX, tagY, tagW, tagH);
    ctx.fillStyle = c.text;
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.fillText(title, tagX + 9, tagY + 14);
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, tagX + 9, tagY + 28);
    ctx.restore();
  }

  function drawFacialWireframe(ctx, landmarks) {
    if (!landmarks) return;
    const pts = landmarks.positions;
    if (!pts || pts.length < 68) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 1.1;

    const connectRange = (start, end, close = false) => {
      ctx.beginPath();
      for (let i = start; i <= end; i++) {
        if (i === start) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      if (close) ctx.closePath();
      ctx.stroke();
    };

    connectRange(0, 16);        // Jawline
    connectRange(17, 21);       // Left eyebrow
    connectRange(22, 26);       // Right eyebrow
    connectRange(27, 30);       // Nose bridge
    connectRange(31, 35, true); // Nose base
    connectRange(36, 41, true); // Left eye
    connectRange(42, 47, true); // Right eye
    connectRange(48, 59, true); // Outer lips
    connectRange(60, 67, true); // Inner lips

    // Mesh lines from eyes/nose to jaw for Face-Login cyber look
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    [[36, 0], [39, 27], [42, 27], [45, 16], [30, 48], [30, 54], [48, 8], [54, 8]].forEach(([a, b]) => {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    });
    ctx.stroke();

    // Glowing landmark dots
    ctx.fillStyle = '#67e8f9';
    for (let i = 0; i < pts.length; i++) {
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function updateBiometricHud(hasFace, bestConf, matchedName, topEmotion) {
    const s1 = document.getElementById('attStep1');
    const s2 = document.getElementById('attStep2');
    const s3 = document.getElementById('attStep3');
    const s4 = document.getElementById('attStep4');
    const confVal = document.getElementById('attHudConfVal');
    const confFill = document.getElementById('attHudConfFill');
    const confSub = document.getElementById('attHudConfSub');

    updateEmotionHud(hasFace ? topEmotion : null);

    if (hasFace) {
      s1?.classList.add('done');
      document.getElementById('attStep1Sub').textContent = 'HOÀN TẤT · 68 ĐIỂM';
      s2?.classList.add('done');
      document.getElementById('attStep2Sub').textContent = topEmotion
        ? `${topEmotion.icon} ${topEmotion.label.toUpperCase()} (${topEmotion.score}%)`
        : 'HOÀN TẤT · NGƯỜI THẬT';
      s3?.classList.add('active');

      if (bestConf > 0) {
        const pct = Math.round(bestConf);
        confVal.textContent = `${pct}%`;
        confFill.style.width = `${pct}%`;
        confSub.textContent = pct >= 80 ? 'TIN CẬY: RẤT CAO' : 'ĐANG ĐỐI CHIẾU...';
        s4?.classList.toggle('done', Boolean(matchedName));
        document.getElementById('attStep4Sub').textContent = matchedName ? `ĐÃ ĐIỂM DANH · ${matchedName}` : 'ĐANG CHỜ KHỚP';
      } else {
        confVal.textContent = '--%';
        confFill.style.width = '30%';
        confSub.textContent = 'CHƯA KHỚP HỒ SƠ';
      }
    } else {
      s1?.classList.remove('done');
      document.getElementById('attStep1Sub').textContent = 'ĐANG CHỜ KHUÔN MẶT';
      s2?.classList.remove('done');
      document.getElementById('attStep2Sub').textContent = 'ĐANG CHỜ';
      s4?.classList.remove('done');
      document.getElementById('attStep4Sub').textContent = 'SẴN SÀNG';
      confVal.textContent = '--%';
      confFill.style.width = '0%';
      confSub.textContent = 'ĐANG CHỜ KHUÔN MẶT';
    }
  }

  const attRawCanvas = document.createElement('canvas');
  const attRawCtx = attRawCanvas.getContext('2d', { willReadFrequently: true });
  const attPrepCanvas = document.createElement('canvas');
  const attPrepCtx = attPrepCanvas.getContext('2d', { willReadFrequently: true });
  const attCropCanvas = document.createElement('canvas');
  attCropCanvas.width = 150;
  attCropCanvas.height = 150;
  const attCropCtx = attCropCanvas.getContext('2d');

  function attMeasureRoiStats(data, w, h) {
    const roiX0 = Math.floor(w * 0.25);
    const roiX1 = Math.floor(w * 0.75);
    const roiY0 = Math.floor(h * 0.15);
    const roiY1 = Math.floor(h * 0.80);
    const hist = new Uint32Array(256);
    let lumaSum = 0;
    let gradSum = 0;
    let roiSamples = 0;
    const stride = w * 4;
    for (let y = roiY0; y < roiY1; y += 2) {
      for (let x = roiX0; x < roiX1; x += 2) {
        const idx = y * stride + x * 4;
        const luma = (data[idx] * 77 + data[idx + 1] * 150 + data[idx + 2] * 29) >> 8;
        hist[luma]++;
        lumaSum += luma;
        const idxR = idx + 4;
        const lumaR = (data[idxR] * 77 + data[idxR + 1] * 150 + data[idxR + 2] * 29) >> 8;
        const idxD = idx + stride;
        const lumaD = (data[idxD] * 77 + data[idxD + 1] * 150 + data[idxD + 2] * 29) >> 8;
        gradSum += Math.abs(luma - lumaR) + Math.abs(luma - lumaD);
        roiSamples++;
      }
    }
    return {
      hist,
      roiSamples,
      avgBrightness: roiSamples > 0 ? lumaSum / roiSamples : 0,
      avgGradient: roiSamples > 0 ? gradSum / roiSamples : 0,
    };
  }

  function attFindPercentile(hist, targetCount) {
    let cum = 0;
    for (let i = 0; i < 256; i++) {
      cum += hist[i];
      if (cum >= targetCount) return i;
    }
    return 255;
  }

  function attBuildEnhancedPass(rawPixels, w, h, stats, { lowPct, highPct, gamma, sharpenAmount }) {
    if (attPrepCanvas.width !== w || attPrepCanvas.height !== h) {
      attPrepCanvas.width = w;
      attPrepCanvas.height = h;
    }
    const outImg = attPrepCtx.createImageData(w, h);
    const out = outImg.data;
    const minP = attFindPercentile(stats.hist, Math.floor(stats.roiSamples * lowPct));
    const maxP = attFindPercentile(stats.hist, Math.floor(stats.roiSamples * highPct));
    const invSpan = 1 / Math.max(18, maxP - minP);
    const lut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const norm = Math.min(1, Math.max(0, (i - minP) * invSpan));
      lut[i] = Math.round(Math.pow(norm, gamma) * 255);
    }
    const totalPixels = w * h;
    const applySharpen = sharpenAmount > 0 && stats.avgGradient < 18;
    const lumaBuf = applySharpen ? new Uint8Array(totalPixels) : null;
    for (let p = 0, idx = 0; p < totalPixels; p++, idx += 4) {
      const r = lut[rawPixels[idx]];
      const g = lut[rawPixels[idx + 1]];
      const b = lut[rawPixels[idx + 2]];
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = 255;
      if (lumaBuf) lumaBuf[p] = (r * 77 + g * 150 + b * 29) >> 8;
    }
    if (lumaBuf) {
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const p = row + x;
          const blur = (lumaBuf[p - w] + lumaBuf[p + w] + lumaBuf[p - 1] + lumaBuf[p + 1]) >> 2;
          const diff = ((lumaBuf[p] - blur) * sharpenAmount) | 0;
          if (diff === 0) continue;
          const idx = p * 4;
          out[idx] = Math.min(255, Math.max(0, out[idx] + diff));
          out[idx + 1] = Math.min(255, Math.max(0, out[idx + 1] + diff));
          out[idx + 2] = Math.min(255, Math.max(0, out[idx + 2] + diff));
        }
      }
    }
    attPrepCtx.putImageData(outImg, 0, 0);
    return attPrepCanvas;
  }

  async function attComputeWebCompatibleDescriptor(sourceCanvas, landmarks) {
    const pts = landmarks?.positions || [];
    if (!pts.length) return null;
    let minX = sourceCanvas.width;
    let minY = sourceCanvas.height;
    let maxX = 0;
    let maxY = 0;
    for (const pt of pts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    // 68-point landmarks stop at eyebrows; lift top edge by ~42% of face height to match MediaPipe 468 forehead
    const foreheadLift = (maxY - minY) * 0.42;
    minY = Math.max(0, minY - foreheadLift);

    const padW = (maxX - minX) * 0.14;
    const padH = (maxY - minY) * 0.14;
    const x0 = Math.max(0, minX - padW);
    const y0 = Math.max(0, minY - padH);
    const x1 = Math.min(sourceCanvas.width, maxX + padW);
    const y1 = Math.min(sourceCanvas.height, maxY + padH);
    const bw = Math.max(10, x1 - x0);
    const bh = Math.max(10, y1 - y0);
    const cx = x0 + bw / 2;
    const cy = y0 + bh / 2;
    const side = Math.max(bw, bh) * 1.15;
    const sx = Math.max(0, Math.min(sourceCanvas.width - side, cx - side / 2));
    const sy = Math.max(0, Math.min(sourceCanvas.height - side, cy - side / 2));
    const sw = Math.min(side, sourceCanvas.width - sx);
    const sh = Math.min(side, sourceCanvas.height - sy);

    attCropCtx.clearRect(0, 0, 150, 150);
    attCropCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, 150, 150);
    return await faceapi.computeFaceDescriptor(attCropCanvas);
  }

  const ATT_MAX_FACE_DISTANCE = 0.56;
  const ATT_CONFIRM_STREAK = 1;
  const attMatchStreaks = new Map();
  const ATT_FAST_DET_OPTS = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.22 });

  function findBestMinDistanceMatch(liveDescriptor) {
    const list = attState.enrolledFaces || [];
    let bestStudent = null;
    let bestDist = Infinity;
    for (const item of list) {
      let studentMin = Infinity;
      for (const storedVec of item.descriptors) {
        const d = faceapi.euclideanDistance(liveDescriptor, storedVec);
        if (d < studentMin) studentMin = d;
      }
      if (studentMin < bestDist) {
        bestDist = studentMin;
        bestStudent = item;
      }
    }
    if (!bestStudent || !Number.isFinite(bestDist) || bestDist > ATT_MAX_FACE_DISTANCE) {
      return {
        label: 'unknown',
        distance: Number.isFinite(bestDist) ? bestDist : 1.0,
      };
    }
    return {
      label: bestStudent.studentId,
      distance: bestDist,
    };
  }

  let isScanningFrame = false;
  async function runFaceScanTick() {
    if (!attState.scanning || isScanningFrame || !attState.modelsLoaded) return;
    const video = document.getElementById('attVideo');
    const canvas = document.getElementById('attOverlayCanvas');
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;

    isScanningFrame = true;
    const t0 = performance.now();
    try {
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const tw = Math.min(256, vw);
      const th = Math.round((vh / vw) * tw);
      if (attRawCanvas.width !== tw || attRawCanvas.height !== th) {
        attRawCanvas.width = tw;
        attRawCanvas.height = th;
      }
      attRawCtx.drawImage(video, 0, 0, tw, th);

      const detOpts = ATT_FAST_DET_OPTS();
      let sourceCanvas = attRawCanvas;
      let detections = await faceapi
        .detectAllFaces(sourceCanvas, detOpts)
        .withFaceLandmarks(true)
        .withFaceExpressions();

      if (!detections.length) {
        attState.consecutiveMisses++;
        if (attState.consecutiveMisses % 3 === 0) {
          const rawPixels = attRawCtx.getImageData(0, 0, tw, th).data;
          const stats = attMeasureRoiStats(rawPixels, tw, th);
          sourceCanvas = attBuildEnhancedPass(rawPixels, tw, th, stats, {
            lowPct: 0.01,
            highPct: 0.78,
            gamma: 0.68,
            sharpenAmount: 0.85,
          });
          detections = await faceapi
            .detectAllFaces(sourceCanvas, detOpts)
            .withFaceLandmarks(true)
            .withFaceExpressions();
        }
      } else {
        attState.consecutiveMisses = 0;
      }

      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }

      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let bestConf = 0;
      let bestName = null;
      let primaryEmotion = null;
      const seenMatchedIds = new Set();

      for (const det of detections) {
        const emotion = parseTopEmotion(det.expressions);
        if (!primaryEmotion) primaryEmotion = emotion;

        if (!attState.enrolledFaces || !attState.enrolledFaces.length) {
          continue;
        }
        const descriptor = await attComputeWebCompatibleDescriptor(sourceCanvas, det.landmarks);
        if (!descriptor) continue;
        const match = findBestMinDistanceMatch(descriptor);
        if (match.label === 'unknown' || match.distance > ATT_MAX_FACE_DISTANCE) {
          continue;
        } else {
          const sid = match.label;
          const sidKey = sid.toUpperCase();
          seenMatchedIds.add(sidKey);
          const streak = (attMatchStreaks.get(sidKey) || 0) + 1;
          attMatchStreaks.set(sidKey, streak);

          const meta = attState.descriptorMeta.get(sidKey);
          const fullName = meta?.fullName || sid;
          const conf = Math.min(99.9, Math.max(72, (1 - match.distance * 0.65) * 100));
          const confStr = conf.toFixed(1);
          if (conf > bestConf) {
            bestConf = conf;
            bestName = fullName;
            primaryEmotion = emotion;
          }

          if (attState.mode === 'auto' && streak >= ATT_CONFIRM_STREAK) {
            const st = attState.statusMap.get(sidKey);
            if ((!st || st.status === 'absent') && !attState.inFlightIds.has(sidKey)) {
              const nowLocal = new Date().toTimeString().slice(0, 8);
              attState.statusMap.set(sidKey, {
                status: 'present',
                time: nowLocal,
                confidence: Number(confStr),
                emotion,
              });
              attState.justCheckedId = sidKey;
              renderAttendanceUI();
              showCamMatchPopup(fullName, sid, nowLocal, emotion);
              speakVietnamese('Đã điểm danh');
              triggerRecordAttendance(sid, fullName, Number(confStr), 'Lecturer Desktop AI', emotion);
            }
          }
        }
      }

      for (const k of Array.from(attMatchStreaks.keys())) {
        if (!seenMatchedIds.has(k)) attMatchStreaks.delete(k);
      }

      updateBiometricHud(detections.length > 0, bestConf, bestName, primaryEmotion);
      const elapsed = Math.round(performance.now() - t0);
      const latEl = document.getElementById('attLatencyVal');
      if (latEl) latEl.textContent = `${elapsed} ms`;
    } catch {
      // Skip transient frame error
    } finally {
      isScanningFrame = false;
    }
  }

  function triggerRecordAttendance(studentId, fullName, confidence, device, emotion = null) {
    const key = studentId.toUpperCase();
    if (attState.inFlightIds.has(key)) return;
    attState.inFlightIds.add(key);
    const meta = attState.descriptorMeta.get(key);
    const deviceTag = emotion ? `${device} · ${emotion.icon} ${emotion.label}` : device;
    postMsg({
      action: 'attendance_record',
      studentId,
      studentName: fullName,
      classId: attState.classId,
      confidence,
      avatar: meta?.avatar || null,
      device: deviceTag,
    });
  }

  function showCamMatchPopup(fullName, studentId, timeText, emotion = null) {
    const toast = document.getElementById('attMatchToast');
    const emojiEl = document.getElementById('attMatchEmoji');
    if (emojiEl) emojiEl.textContent = emotion?.icon || '✓';
    document.getElementById('attMatchTitle').textContent = `${fullName} — Điểm danh thành công`;
    const emoText = emotion ? ` · ${emotion.icon} ${emotion.label}` : '';
    document.getElementById('attMatchSub').textContent = `MSSV ${studentId} · ${timeText}${emoText}`;
    toast.classList.add('show');
    if (attState.popupTimer) clearTimeout(attState.popupTimer);
    attState.popupTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  function renderAttendanceUI() {
    const total = attState.students.length;
    let present = 0;
    let late = 0;
    attState.students.forEach((st) => {
      const rec = attState.statusMap.get(st.id.toUpperCase());
      if (rec?.status === 'present') present++;
      else if (rec?.status === 'late') late++;
    });
    const checked = present + late;
    const absent = Math.max(0, total - checked);
    const pct = total > 0 ? Math.round((checked / total) * 100) : 0;

    document.getElementById('attKpiTotal').textContent = total;
    document.getElementById('attKpiPresent').textContent = checked;
    document.getElementById('attKpiAbsent').textContent = absent;

    document.getElementById('attScanProgressLabel').textContent = `${pct}%`;
    document.getElementById('attScanProgressFill').style.width = `${pct}%`;
    document.getElementById('attPipelinePct').textContent = `${pct}%`;
    document.getElementById('attPipelineBar').style.width = `${pct}%`;

    const q = (document.getElementById('attSearchInput')?.value || '').trim().toLowerCase();
    const listEl = document.getElementById('attStudentList');
    const filtered = attState.students.filter((st) => {
      const rec = attState.statusMap.get(st.id.toUpperCase()) || { status: 'absent' };
      if (attState.filter !== 'all' && rec.status !== attState.filter) return false;
      if (q) {
        return st.fullName.toLowerCase().includes(q) || st.id.toLowerCase().includes(q);
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = '<div style="color:#64748b;text-align:center;padding:24px 8px;font-size:0.82rem;">Không có sinh viên phù hợp bộ lọc.</div>';
      return;
    }

    listEl.innerHTML = filtered
      .map((st) => {
        const key = st.id.toUpperCase();
        const rec = attState.statusMap.get(key) || { status: 'absent', time: 'Chưa điểm danh' };
        const isPresent = rec.status === 'present' || rec.status === 'late';
        const badgeLabel = rec.status === 'present' ? 'CÓ MẶT' : rec.status === 'late' ? 'ĐI MUỘN' : 'VẮNG';
        const initials = (st.fullName || 'SV').trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase() || '').join('');
        const avatarHtml = st.avatar
          ? `<img src="${escapeHtml(st.avatar)}" class="att-st-avatar" alt="" />`
          : `<div class="att-st-avatar">${escapeHtml(initials || 'SV')}</div>`;
        const flashClass = attState.justCheckedId === key ? 'just-checked' : '';
        const emoHtml = isPresent && rec.emotion?.icon
          ? `<span class="att-emotion-pill" title="Cảm xúc: ${escapeHtml(rec.emotion.label)} (${rec.emotion.score || 0}%)">${rec.emotion.icon} ${escapeHtml(rec.emotion.label)}</span>`
          : '';
        return `
          <div class="att-student-row ${isPresent ? 'is-present' : ''} ${flashClass}">
            <div class="att-st-left">
              ${avatarHtml}
              <div class="att-st-info">
                <div class="att-st-name">${escapeHtml(st.fullName)}</div>
                <div class="att-st-sub">${escapeHtml(st.id)} · ${escapeHtml(rec.time)}</div>
              </div>
            </div>
            <div class="att-st-actions">
              ${emoHtml}
              <span class="att-status-pill ${rec.status}">${badgeLabel}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function openAttendancePage(classId) {
    const cls = allClasses.find((c) => c.id === classId);
    attState.classId = classId;
    attState.classObj = cls || null;
    attState.students = [];
    attState.statusMap.clear();
    attState.descriptorMeta.clear();
    attState.faceMatcher = null;
    attState.justCheckedId = null;
    attState.paused = false;
    attMatchStreaks.clear();
    ensureAudioUnlocked();

    document.getElementById('attClassName').textContent = cls ? cls.className : classId;
    document.getElementById('attClassCode').textContent = cls ? cls.joinCode : '';
    document.getElementById('attClassMeta').innerHTML = `
      <span>📍 ${escapeHtml(cls?.roomText || 'Phòng học')}</span>
      <span>·</span>
      <span>🕒 ${escapeHtml(cls?.scheduleText || 'Lịch học')}</span>
      <span>·</span>
      <span>${escapeHtml(cls?.semester || '')}</span>
    `;

    switchView('attendance');
    startAttClock();
    renderAttendanceUI();
    postMsg({ action: 'attendance_init', classId });
    attState.startedAt = new Date().toTimeString().slice(0, 8);
    startAttCamera();
  }

  let sharedAudioCtx = null;
  function ensureAudioUnlocked() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => { });
      }
      return sharedAudioCtx;
    } catch {
      return null;
    }
  }
  document.addEventListener('pointerdown', ensureAudioUnlocked, { passive: true });

  function playChimeTone() {
    try {
      const ctx = ensureAudioUnlocked();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      osc1.frequency.exponentialRampToValueAtTime(1320, now + 0.14);
      gain1.gain.setValueAtTime(0.22, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.3);
    } catch {
      // Ignore audio context errors
    }
  }

  function speakWithWebSpeech(text) {
    if (!('speechSynthesis' in window) || !text) return;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.rate = 1.02;
      utter.volume = 1.0;
      const voices = window.speechSynthesis.getVoices() || [];
      const viVoice = voices.find((v) => /vi/i.test(v.lang));
      if (viVoice) utter.voice = viVoice;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speechSynthesis errors
    }
  }

  function speakVietnamese(text) {
    playChimeTone();
    postMsg({ action: 'speak_vi', text });
  }

  window.onSpeakVi = function (res) {
    if (res?.base64) {
      try {
        const audio = new Audio(`data:audio/mpeg;base64,${res.base64}`);
        audio.volume = 1.0;
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => speakWithWebSpeech(res?.text));
        }
        return;
      } catch {
        // Fallback to speechSynthesis
      }
    }
    speakWithWebSpeech(res?.text);
  };

  window.onAttendanceInit = function (res) {
    if (res?.classId !== attState.classId) return;
    attState.students = Array.isArray(res?.students) ? res.students : [];
    const descriptors = Array.isArray(res?.descriptors) ? res.descriptors : [];

    // Start each attendance session fresh (all students begin as absent until scanned in this session)
    attState.statusMap.clear();
    attMatchStreaks.clear();

    attState.descriptorMeta.clear();
    attState.enrolledFaces = [];
    if (typeof faceapi !== 'undefined' && descriptors.length > 0) {
      descriptors.forEach((item) => {
        if (!Array.isArray(item.descriptors) || !item.descriptors.length) return;
        const floatList = item.descriptors
          .filter((d) => Array.isArray(d) && d.length === 128)
          .map((d) => new Float32Array(d));
        if (!floatList.length) return;
        attState.enrolledFaces.push({
          studentId: item.studentId,
          fullName: item.fullName,
          avatar: item.avatar,
          descriptors: floatList,
        });
        attState.descriptorMeta.set(String(item.studentId).toUpperCase(), {
          fullName: item.fullName,
          avatar: item.avatar,
        });
      });
    }

    renderAttendanceUI();
  };

  window.onAttendanceRecorded = function (res) {
    const key = String(res?.studentId || '').toUpperCase();
    attState.inFlightIds.delete(key);
    const existing = attState.statusMap.get(key);
    if (!res?.ok) {
      showToast('Chưa đồng bộ được lên máy chủ (đã giữ trạng thái cục bộ).', 'error');
      return;
    }
    const rec = res?.data?.record;
    const nowLocal = existing?.time || new Date().toTimeString().slice(0, 8);
    const alreadyOptimistic = Boolean(existing && existing.status === 'present');
    attState.statusMap.set(key, {
      status: 'present',
      time: nowLocal,
      confidence: rec?.confidence || existing?.confidence || 99,
      emotion: existing?.emotion || null,
    });
    if (!alreadyOptimistic) {
      attState.justCheckedId = key;
      renderAttendanceUI();
      if (res?.data?.success || rec) {
        const meta = attState.descriptorMeta.get(key);
        const name = rec?.studentName || meta?.fullName || key;
        showCamMatchPopup(name, rec?.studentId || key, nowLocal, existing?.emotion || null);
        speakVietnamese('Đã điểm danh');
      }
    }
    postMsg({ action: 'dashboard_load_data' });
  };

  window.onAttendanceSessionSaved = function (res) {
    const btn = document.getElementById('btnAttFinish');
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⏹ Kết thúc Điểm danh';
    }
    stopAttCamera();
    if (attState.clockTimer) clearInterval(attState.clockTimer);

    if (res?.ok && res?.data?.success) {
      showToast('Đã lưu kết quả buổi điểm danh vào cơ sở dữ liệu PostgreSQL!');
      speakVietnamese('Đã kết thúc và lưu buổi điểm danh');
    } else {
      const detail = res?.data?.detail ? ` (${res.data.detail})` : '';
      showToast(`Không thể lưu phiên điểm danh${detail}.`, 'error');
    }
    postMsg({ action: 'dashboard_load_data' });
    switchView('classes');
  };

  // Attendance View Controls
  document.getElementById('btnBackFromAttendance')?.addEventListener('click', () => {
    stopAttCamera();
    if (attState.clockTimer) clearInterval(attState.clockTimer);
    switchView('classes');
  });

  const togglePause = () => {
    attState.paused = !attState.paused;
    setAttScanning(!attState.paused);
  };
  document.getElementById('btnAttPause')?.addEventListener('click', togglePause);
  document.getElementById('btnAttPauseBottom')?.addEventListener('click', togglePause);

  document.getElementById('btnAttStartStop')?.addEventListener('click', () => {
    if (attState.scanning) {
      attState.paused = true;
      setAttScanning(false);
    } else {
      attState.paused = false;
      if (!attState.stream) startAttCamera();
      else setAttScanning(true);
    }
  });

  document.getElementById('btnAttSwitchCam')?.addEventListener('click', async () => {
    if (attState.devices.length <= 1) {
      showToast('Chỉ phát hiện 1 camera trên thiết bị.');
      return;
    }
    attState.deviceIndex = (attState.deviceIndex + 1) % attState.devices.length;
    await startAttCamera();
  });

  document.getElementById('btnAttFinish')?.addEventListener('click', () => {
    const btn = document.getElementById('btnAttFinish');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang lưu kết quả buổi học...';
    }
    let presentCount = 0;
    let lateCount = 0;
    const details = attState.students.map((st) => {
      const rec = attState.statusMap.get(st.id.toUpperCase()) || { status: 'absent', time: '' };
      if (rec.status === 'present') presentCount++;
      else if (rec.status === 'late') lateCount++;
      return {
        studentId: st.id,
        fullName: st.fullName,
        status: rec.status,
        time: rec.time || '',
        emotion: rec.emotion?.key || null,
        emotionIcon: rec.emotion?.icon || '',
        emotionLabel: rec.emotion?.label || '',
        emotionScore: rec.emotion?.score || 0,
      };
    });
    const totalStudents = attState.students.length;
    const absentCount = Math.max(0, totalStudents - presentCount - lateCount);
    const attendanceRate = totalStudents > 0 ? Math.round(((presentCount + lateCount) / totalStudents) * 1000) / 10 : 0;

    postMsg({
      action: 'attendance_save_session',
      classId: attState.classId || '',
      className: attState.classObj?.className || '',
      lecturerId: lecturerId || '',
      startedAt: attState.startedAt || new Date().toTimeString().slice(0, 8),
      endedAt: new Date().toTimeString().slice(0, 8),
      totalStudents,
      presentCount,
      lateCount,
      absentCount,
      attendanceRate,
      details,
    });
  });

  document.querySelectorAll('.att-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.att-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      attState.filter = btn.getAttribute('data-filter') || 'all';
      renderAttendanceUI();
    });
  });

  document.getElementById('attSearchInput')?.addEventListener('input', renderAttendanceUI);
  document.getElementById('historySearchInput')?.addEventListener('input', renderHistory);
  document.getElementById('historySemesterFilter')?.addEventListener('change', renderHistory);

  renderLoadingSkeleton();
  postMsg({ action: 'dashboard_load_data' });
})();
