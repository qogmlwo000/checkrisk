// ============== 초기화 / 이벤트 ==============

function tick() {
  const now = new Date();

  document.getElementById("nowClock").textContent = window.hhmmss(now);
  document.getElementById("nowDate").textContent =
    now.getFullYear() + "." +
    String(now.getMonth() + 1).padStart(2, "0") + "." +
    String(now.getDate()).padStart(2, "0") + " " +
    ["일","월","화","수","목","금","토"][now.getDay()];

  const { date: activeExsd, label } = window.getActiveExsd(now);
  const remainMs = activeExsd.getTime() - now.getTime();
  const cdText = window.msToCountdown(remainMs);
  document.getElementById("nextExsd").textContent = "Exsd " + label;
  document.getElementById("countdown").textContent = cdText;
  // 좁은 화면용 툴바 미니 카운트다운
  const miniExsd = document.getElementById("miniExsd");
  const miniTime = document.getElementById("miniTime");
  if (miniExsd) miniExsd.textContent = "Exsd " + label;
  if (miniTime) miniTime.textContent = cdText;

  // 마감 임박 펄스 — 카운트다운 위젯/미니 카운트다운/캡처 헤더가 body 클래스를 참조
  const remainMin = remainMs / 60000;
  document.body.classList.toggle("is-urgent", remainMin <= window.THRESHOLDS.URGENT_REMAIN_MIN);
  document.body.classList.toggle("is-critical", remainMin <= window.THRESHOLDS.CRITICAL_REMAIN_MIN);

  // 긴급 알림(플래시·소리·브라우저 알림) — 임계 시간 교차 감지
  if (window.alertTick) window.alertTick(remainMin, label);

  if (window.recomputePack) window.recomputePack();
  if (window.recomputePick) window.recomputePick();
}

function renderExsdChips() {
  const root = document.getElementById("exsdChips");
  root.innerHTML = "";
  const now = new Date();
  const { label: activeLabel, manual } = window.getActiveExsd(now);
  const sorted = [...window.EXSD_LIST].sort();
  sorted.forEach(t => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "exsd-chip";
    chip.dataset.exsd = t;
    const isActive = t === activeLabel;
    if (isActive) chip.classList.add("next");
    if (isActive && manual) chip.classList.add("manual");
    chip.setAttribute("aria-pressed", isActive ? "true" : "false");
    chip.title = (isActive && manual)
      ? `Exsd ${t} 수동 선택 중 — 다시 누르면 자동`
      : `Exsd ${t} 기준으로 보기`;
    chip.textContent = t;
    root.appendChild(chip);
  });
}

// 일정 칩 클릭 → 기준 마감 셀렉트와 동일하게 동작 (수동 선택 칩을 다시 누르면 자동)
function bindExsdChips() {
  const root = document.getElementById("exsdChips");
  const sel = document.getElementById("exsdSelect");
  if (!root || !sel) return;
  root.addEventListener("click", (e) => {
    const chip = e.target.closest(".exsd-chip");
    if (!chip) return;
    const t = chip.dataset.exsd;
    const cur = sel.value;
    const { label: activeLabel } = window.getActiveExsd(new Date());
    let next = t;
    if (cur === t) next = "auto";                                  // 수동 선택 해제
    else if (cur === "auto" && t === activeLabel) return;          // 이미 자동으로 같은 마감
    sel.value = next;
    sel.dispatchEvent(new Event("change"));
  });
}

function populateExsdSelector() {
  const sel = document.getElementById("exsdSelect");
  if (!sel) return;
  // 옵션 채우기 (기본 "자동" 옵션은 HTML에 이미 있음)
  const sorted = [...window.EXSD_LIST].sort();
  sorted.forEach(t => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = `Exsd ${t}`;
    sel.appendChild(opt);
  });
  sel.value = window.getSelectedExsdLabel();
  syncExsdSelectorStyle();

  sel.addEventListener("change", () => {
    window.setSelectedExsdLabel(sel.value);
    syncExsdSelectorStyle();
    tick();                       // 즉시 topbar/계산 갱신
    renderExsdChips();
    if (window.showToast) {
      const label = sel.value === "auto" ? "다음 Exsd (자동)" : `Exsd ${sel.value}`;
      window.showToast(`⏰ 기준 마감 시간 변경 → ${label}`, "ok");
    }
  });
}
function syncExsdSelectorStyle() {
  const sel = document.getElementById("exsdSelect");
  if (!sel) return;
  sel.classList.toggle("manual", sel.value !== "auto");
}

function bindPickSingu() {
  const wrap   = document.getElementById("pickSinguClock");
  if (!wrap) return;
  const hidden = document.getElementById("pickSinguTime"); // 진실원본 "HH:MM"
  const hEl    = document.getElementById("pickSinguH");
  const mEl    = document.getElementById("pickSinguM");
  const clear  = document.getElementById("pickSinguClear");

  const pad = n => String(n).padStart(2, "0");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // hidden("HH:MM") → 화면 세그먼트 동기화 (부수효과 없음)
  function render() {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hidden.value || "");
    if (m) {
      if (document.activeElement !== hEl) hEl.value = pad(+m[1]);
      if (document.activeElement !== mEl) mEl.value = pad(+m[2]);
      wrap.classList.add("set");
    } else {
      if (document.activeElement !== hEl) hEl.value = "";
      if (document.activeElement !== mEl) mEl.value = "";
      wrap.classList.remove("set");
    }
  }
  window.renderPickSinguClock = render;

  // 세그먼트 → hidden 반영 + 영속/재계산/원격동기화
  function commit(toast) {
    const h = parseInt(hEl.value, 10);
    const m = parseInt(mEl.value, 10);
    const val = (Number.isFinite(h) && Number.isFinite(m))
      ? pad(clamp(h, 0, 23)) + ":" + pad(clamp(m, 0, 59))
      : "";
    hidden.value = val;
    window.setPickSinguLabel(val);
    wrap.classList.toggle("set", !!val);
    window.recomputePick && window.recomputePick();
    window.onLocalChange && window.onLocalChange(hidden);
    if (toast && window.showToast) {
      window.showToast(val ? `🕒 단일 설정 시각 → ${val}` : "🕒 단일 설정 시각 해제", "ok");
    }
  }

  function onSegInput(el, isHour) {
    el.value = el.value.replace(/\D/g, "").slice(0, 2);
    if (isHour && el.value.length === 2) { mEl.focus(); mEl.select(); }
    commit(false); // 둘 중 하나라도 비면 해제, 둘 다 차면 반영
  }

  // ↑↓ / 휠 증감 (랩어라운드, 비어있으면 0부터)
  function bump(el, isHour, dir) {
    const max = isHour ? 23 : 59;
    let cur = parseInt(el.value, 10);
    if (!Number.isFinite(cur)) cur = dir > 0 ? -1 : max + 1;
    let next = cur + dir;
    if (next > max) next = 0;
    if (next < 0) next = max;
    el.value = pad(next);
    const other = isHour ? mEl : hEl;       // 다른 칸이 비면 00으로 채워 유효화
    if (other.value === "") other.value = "00";
    commit(false);
  }

  [[hEl, true], [mEl, false]].forEach(([el, isHour]) => {
    el.addEventListener("input",  () => onSegInput(el, isHour));
    el.addEventListener("change", () => commit(true));
    el.addEventListener("focus",  () => el.select());
    el.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp")   { e.preventDefault(); bump(el, isHour, +1); }
      if (e.key === "ArrowDown") { e.preventDefault(); bump(el, isHour, -1); }
    });
    el.addEventListener("wheel", (e) => {
      e.preventDefault(); bump(el, isHour, e.deltaY < 0 ? +1 : -1);
    }, { passive: false });
  });

  // 라벨/아이콘 영역 클릭 → 시 입력 포커스
  wrap.addEventListener("click", (e) => {
    if (e.target.closest(".singu-ico, .singu-label")) hEl.focus();
  });

  if (clear) clear.addEventListener("click", () => {
    hEl.value = ""; mEl.value = ""; commit(true);
  });

  // 초기값 복원 (localStorage) — firebase 구독이 오면 이후 덮어씀
  let stored = "";
  try { stored = localStorage.getItem("checkrisk_pick_singu") || ""; } catch (e) {}
  hidden.value = stored;
  render();
}

function bindInputs() {
  // 공유 대상 입력칸(data-field)만 동기화한다. 시뮬레이션 입력칸 등 data-field가 없는 요소의 이벤트가
  // onLocalChange(undefined 경로 → 전체 큐잉)로 흘러가 불필요한 전체 쓰기가 생기지 않도록 막는다.
  const isShared = (el) => !!(el && el.dataset && el.dataset.field);
  document.getElementById("packGroups").addEventListener("input", (e) => {
    if (!isShared(e.target)) return;
    window.recomputePack();
    window.onLocalChange && window.onLocalChange(e.target);
  });
  const pickTbody = document.getElementById("pickTbody");
  pickTbody.addEventListener("input", (e) => {
    if (!isShared(e.target)) return;
    window.recomputePick();
    window.onLocalChange && window.onLocalChange(e.target);
  });
  pickTbody.addEventListener("change", (e) => {
    if (!isShared(e.target)) return;
    window.recomputePick();
    window.onLocalChange && window.onLocalChange(e.target);
  });

  // 캡처 버튼 — body 전역 위임 (동적 생성 그룹 캡처 버튼 포함)
  document.body.addEventListener("click", (e) => {
    const cap = e.target.closest(".capture-btn");
    if (cap) {
      const target = cap.dataset.target;
      const includeHeader = cap.dataset.includeHeader !== "false";
      window.captureToClipboard(target, { includeHeader });
      return;
    }
    const rst = e.target.closest(".reset-btn");
    if (rst) handleReset(rst);
  });
}

function handleReset(btn) {
  // 대상 결정 + 라벨
  let inputs = [], label = "";
  if (btn.dataset.resetGroup) {
    const grp = btn.dataset.resetGroup;
    const root = document.querySelector(`.pack-group[data-capture-group="${cssE(grp)}"]`);
    if (!root) return;
    inputs = root.querySelectorAll("input, select");
    label = grp;
  } else if (btn.dataset.resetTarget) {
    const t = document.getElementById(btn.dataset.resetTarget);
    if (!t) return;
    inputs = t.querySelectorAll("input, select");
    label = btn.dataset.resetTarget === "pickCard" ? "PICK" : btn.dataset.resetTarget;
  } else {
    return;
  }

  if (!confirm(`${label} 입력값을 모두 초기화하시겠습니까?\n(실시간 공유 중인 다른 사용자 화면도 함께 초기화됩니다.)`)) return;

  inputs.forEach(el => {
    if (el.tagName === "SELECT") el.value = "-";
    else el.value = "";
  });

  // PICK 초기화 시 단일 설정 시각도 함께 해제 (localStorage + 시계 표시 갱신)
  if (btn.dataset.resetTarget === "pickCard") {
    const si = document.getElementById("pickSinguTime");
    if (si) si.value = "";
    window.setPickSinguLabel && window.setPickSinguLabel("");
    window.renderPickSinguClock && window.renderPickSinguClock();
  }

  // 재계산 + 원격 동기화
  window.recomputePack && window.recomputePack();
  window.recomputePick && window.recomputePick();
  window.onLocalChange && window.onLocalChange();

  if (window.showToast) window.showToast(`✅ ${label} 초기화 완료`, "ok");
}
function cssE(s) { return (window.CSS && CSS.escape) ? CSS.escape(s) : s.replace(/"/g, '\\"'); }

function bindTabs() {
  const btns = document.querySelectorAll(".tab-btn");
  const select = (tab) => {
    btns.forEach(b => {
      const active = b.dataset.tab === tab;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll("main > .card").forEach(c => {
      c.hidden = c.id !== tab;
    });
    // 인스펙터의 탭 전용 영역 (PACK 충원 추천 · AI 가이드)
    document.querySelectorAll("[data-tab-scope]").forEach(el => {
      el.hidden = el.dataset.tabScope !== tab;
    });
    localStorage.setItem("checkrisk_tab", tab);
  };
  btns.forEach(b => b.addEventListener("click", () => select(b.dataset.tab)));
  const saved = localStorage.getItem("checkrisk_tab");
  select((saved === "packCard" || saved === "pickCard") ? saved : "packCard");
}

// 테마: 저장된 선택이 있으면 그것, 없으면 시스템 설정(prefers-color-scheme)을 실시간으로 따라감
function getStoredTheme() {
  try {
    const v = localStorage.getItem("checkrisk_theme");
    return (v === "light" || v === "dark") ? v : null;
  } catch (e) { return null; }
}
function bindThemeToggle() {
  const btn = document.getElementById("themeToggle");
  const root = document.documentElement;
  const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const apply = (t) => { root.setAttribute("data-theme", t); syncThemeIcon(); };

  apply(getStoredTheme() || (mq && mq.matches ? "dark" : "light"));

  if (mq) {
    const onSystemChange = (e) => { if (!getStoredTheme()) apply(e.matches ? "dark" : "light"); };
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  }

  btn.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try { localStorage.setItem("checkrisk_theme", next); } catch (e) {}
    apply(next);
  });
}
function syncThemeIcon() {
  const root = document.documentElement;
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  const dark = root.getAttribute("data-theme") === "dark";
  btn.innerHTML = window.icon(dark ? "i-moon" : "i-sun");
  btn.title = dark ? "다크 모드 — 누르면 라이트로 전환" : "라이트 모드 — 누르면 다크로 전환";
}

// 공지 배너: 문구를 6초마다 페이드 전환, 클릭하면 다음 문구
function initNotice() {
  const root = document.getElementById("ticker");
  if (!root) return;
  const msgs = [...root.querySelectorAll(".notice-msg")];
  const count = root.querySelector(".notice-count");
  if (msgs.length === 0) return;
  msgs.forEach(m => { m.title = m.textContent; });
  let i = Math.max(0, msgs.findIndex(m => m.classList.contains("is-active")));
  const show = (n) => {
    msgs[i].classList.remove("is-active");
    i = (n + msgs.length) % msgs.length;
    msgs[i].classList.add("is-active");
    if (count) count.textContent = `${i + 1} / ${msgs.length}`;
  };
  show(i);
  if (msgs.length < 2) { if (count) count.hidden = true; return; }
  let timer = setInterval(() => show(i + 1), 6000);
  root.addEventListener("click", () => {
    show(i + 1);
    clearInterval(timer);
    timer = setInterval(() => show(i + 1), 6000);
  });
}

// PACK 상세 분석 줄 표시/숨김 (캡처는 그룹 단위라 이 설정과 무관하게 항상 포함됨)
function bindDescToggle() {
  const cb = document.getElementById("descToggle");
  const card = document.getElementById("packCard");
  if (!cb || !card) return;
  let on = true;
  try { on = localStorage.getItem("checkrisk_pack_desc") !== "0"; } catch (e) {}
  cb.checked = on;
  const apply = () => card.classList.toggle("hide-desc", !cb.checked);
  apply();
  cb.addEventListener("change", () => {
    apply();
    try { localStorage.setItem("checkrisk_pack_desc", cb.checked ? "1" : "0"); } catch (e) {}
  });
}

document.addEventListener("DOMContentLoaded", () => {
  window.renderPackTables();
  window.renderPickTable();
  bindInputs();
  bindPickSingu();
  bindTabs();
  bindThemeToggle();
  bindDescToggle();
  initNotice();
  populateExsdSelector();
  bindExsdChips();

  // v2: 종합 요약 바 / 내보내기·스냅샷 / 긴급 알림
  if (window.initExportSnap) window.initExportSnap();
  if (window.initAlerts) window.initAlerts();
  if (window.initSim) window.initSim();

  tick();
  renderExsdChips();
  if (window.refreshSummary) window.refreshSummary();

  setInterval(tick, 1000);
  setInterval(renderExsdChips, 60 * 1000);
});
