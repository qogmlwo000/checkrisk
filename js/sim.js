// ============== 가상 배치 시뮬레이션 ==============
// 공유 값을 건드리지 않고 "여기서 n명 빼서 저기 넣으면?"을 미리 계산한다.
//  - 상태는 실제 현 인원 대비 차이(±n)만 메모리에 보관 (Firestore/localStorage에 쓰지 않음, 새로고침 시 소멸)
//  - pack.js/pick.js의 readXRow가 Sim.delta()를 더해 계산 → 계산 함수는 그대로
//  - 시뮬 입력칸(.sim-input)에는 data-field가 없어 공유 동기화 수집 대상이 아님

(function () {
  const $ = id => document.getElementById(id);
  const cssE = s => (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/"/g, '\\"');
  const esc = s => String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
  const SCOPE_LABEL = { pack: "PACK", pick: "PICK" };

  const state = { active: false, suspended: false, deltas: { pack: {}, pick: {} } };
  let lastPanelHTML = "";

  // ---------- 행 / 값 ----------
  function rowEl(scope, key) {
    return scope === "pack"
      ? document.querySelector(`#packGroups tr[data-pp="${cssE(key)}"]`)
      : document.querySelector(`#pickTbody tr[data-floor="${cssE(key)}"]`);
  }
  function keyOf(tr) {
    return tr.dataset.pp !== undefined ? ["pack", tr.dataset.pp] : ["pick", tr.dataset.floor];
  }
  function realInput(tr) { return tr ? tr.querySelector('input[data-field="currHC"]') : null; }
  function realHC(tr) {
    const el = realInput(tr);
    const v = el ? parseFloat(el.value) : NaN;
    return isFinite(v) ? v : 0;
  }
  function simHC(scope, key) {
    return Math.max(0, realHC(rowEl(scope, key)) + (state.deltas[scope][key] || 0));
  }
  function setSimHC(scope, key, value) {
    const tr = rowEl(scope, key);
    if (!tr) return;
    const v = Math.max(0, Math.min(999, Math.round(value)));
    const d = v - realHC(tr);
    if (d) state.deltas[scope][key] = d;
    else delete state.deltas[scope][key];
  }
  function changes() {
    const out = [];
    ["pack", "pick"].forEach(scope => {
      Object.entries(state.deltas[scope]).forEach(([key, d]) => { if (d) out.push({ scope, key, d }); });
    });
    return out;
  }

  function recompute() {
    window.recomputePack && window.recomputePack();
    window.recomputePick && window.recomputePick();
  }
  function toast(msg, kind) { window.showToast && window.showToast(msg, kind || ""); }

  // ---------- 모드 전환 ----------
  // 시뮬 중에는 실제(공유) 값을 바꾸는 컨트롤을 잠근다
  function lockRealControls(lock) {
    document.querySelectorAll("#packGroups input[data-field], #pickTbody input[data-field]")
      .forEach(el => { el.readOnly = lock; });
    document.querySelectorAll("#pickTbody select[data-field], #pickSinguH, #pickSinguM, #pickSinguClear, .reset-btn")
      .forEach(el => { el.disabled = lock; });
  }

  function enter() {
    if (state.active) return;
    state.active = true;
    lastPanelHTML = "";
    document.body.classList.add("sim-mode");
    lockRealControls(true);
    const card = $("simCard"); if (card) card.hidden = false;
    const btn = $("simBtn"); if (btn) btn.setAttribute("aria-pressed", "true");
    recompute();
  }

  function exit(force) {
    if (!state.active) return;
    if (!force && changes().length &&
        !confirm("시뮬레이션을 종료하면 바꾼 인원이 모두 사라집니다.\n(실제 공유 값은 그대로입니다) 종료할까요?")) return;
    state.active = false;
    state.deltas = { pack: {}, pick: {} };
    document.body.classList.remove("sim-mode");
    lockRealControls(false);
    document.querySelectorAll(".sim-step, .sim-delta").forEach(el => el.remove());
    document.querySelectorAll("tr.sim-changed").forEach(tr => tr.classList.remove("sim-changed"));
    const card = $("simCard"); if (card) card.hidden = true;
    const btn = $("simBtn"); if (btn) btn.setAttribute("aria-pressed", "false");
    recompute();
  }

  function clearAll() {
    state.deltas = { pack: {}, pick: {} };
    recompute();
  }

  // 시뮬 결과를 실제(공유) 현 인원으로 반영
  function applyToReal() {
    const list = changes().map(({ scope, key, d }) => {
      const tr = rowEl(scope, key);
      const el = realInput(tr);
      if (!el) return null;
      const real = realHC(tr);
      const next = Math.max(0, real + d);
      return { el, next, label: `${SCOPE_LABEL[scope]} ${key}: ${el.value === "" ? "-" : real} → ${next}명` };
    }).filter(Boolean);

    if (list.length === 0) { toast("적용할 변경이 없습니다.", "error"); return; }
    if (!confirm(`현 인원 ${list.length}건을 실제 값으로 적용합니다.\n공유 중인 다른 사용자 화면에도 반영됩니다.\n\n` +
                 list.map(c => "· " + c.label).join("\n"))) return;

    exit(true);
    list.forEach(c => {
      c.el.value = String(c.next);
      window.onLocalChange && window.onLocalChange(c.el);   // 바뀐 칸만 공유 동기화
    });
    recompute();
    toast(`현 인원 ${list.length}건을 실제 값으로 적용했습니다.`, "ok");
  }

  // 충원 추천 줄 → 시뮬레이션에 이동 반영
  function applyMove(ds) {
    const scope = ds.simScope, to = ds.simTo, from = ds.simFrom, hc = parseInt(ds.simHc, 10);
    if (!scope || !to || !(hc > 0) || !rowEl(scope, to)) return;
    enter();
    let moved = hc;
    if (from) {
      const avail = simHC(scope, from);
      moved = Math.min(hc, avail);
      if (moved <= 0) { toast(`${from}에 옮길 인원이 없습니다.`, "error"); return; }
      setSimHC(scope, from, avail - moved);
    }
    setSimHC(scope, to, simHC(scope, to) + moved);
    recompute();
    toast(`시뮬레이션에 반영: ${from || "외부"} → ${to} ${moved}명`, "ok");
  }

  // ---------- 표 칸 그리기 (recompute* 에서 행마다 호출) ----------
  function paintRow(tr, real, sim) {
    const td = tr.querySelector("td.hc-cell");
    if (!td) return;
    let step = td.querySelector(".sim-step");
    if (!step) {
      step = document.createElement("div");
      step.className = "sim-step";
      step.innerHTML =
        `<button type="button" class="sim-btn" data-sim-dir="-1" tabindex="-1" aria-label="1명 빼기">−</button>` +
        `<input class="sim-input" type="number" min="0" step="1" inputmode="numeric" placeholder="-" aria-label="시뮬레이션 현 인원" />` +
        `<button type="button" class="sim-btn" data-sim-dir="1" tabindex="-1" aria-label="1명 더하기">+</button>`;
      td.appendChild(step);
      const badge = document.createElement("span");
      badge.className = "sim-delta";
      td.appendChild(badge);
    }
    const d = sim - real;
    const input = step.querySelector(".sim-input");
    if (document.activeElement !== input) {
      const realEmpty = (realInput(tr) || {}).value === "";
      const want = (realEmpty && d === 0) ? "" : String(sim);
      if (input.value !== want) input.value = want;
    }
    const badge = td.querySelector(".sim-delta");
    const txt = d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "";
    if (badge.textContent !== txt) badge.textContent = txt;
    badge.className = "sim-delta" + (d > 0 ? " up" : d < 0 ? " down" : "");
    tr.classList.toggle("sim-changed", d !== 0);
  }

  // ---------- 인스펙터 패널 ----------
  const RANK = { danger: 3, warn: 2, safe: 1, idle: 0 };
  function stateText(s) {
    if (s.state === "danger") return `위험 ${s.dangerN}건`;
    if (s.state === "warn") return `주의 ${s.warnN}건`;
    return s.text;
  }
  function cmpRow(label, a, b, cmp) {
    const cls = cmp < 0 ? "better" : cmp > 0 ? "worse" : "";
    return `<div class="sim-cmp-row"><span class="sc-label">${label}</span>` +
           `<span class="sc-val">${a} <span class="sc-arrow">→</span> <b class="${cls}">${b}</b></span></div>`;
  }

  function renderPanel() {
    const body = $("simBody");
    if (!state.active || !body || !window.computeSummary) return;

    const list = changes();
    let html = "";
    if (list.length === 0) {
      html += `<div class="sim-empty">현 인원 칸의 <b>−</b> / <b>+</b>로 인원을 옮기거나, 충원 추천 줄을 눌러 이동을 시험해 보세요. 여기서 바꾼 값은 공유되지 않습니다.</div>`;
    } else {
      let added = 0, removed = 0;
      html += `<div class="sim-sec-title">이동 내역</div><div class="sim-moves">`;
      list.forEach(({ scope, key, d }) => {
        if (d > 0) added += d; else removed -= d;
        html += `<div class="sim-move"><span class="sm-scope">${SCOPE_LABEL[scope]}</span>` +
                `<span class="sm-key">${esc(key)}</span>` +
                `<span class="sm-delta ${d > 0 ? "up" : "down"}">${d > 0 ? "+" : "−"}${Math.abs(d)}</span>` +
                `<button type="button" class="sm-x" data-sim-clear="${esc(scope + "|" + key)}" aria-label="${esc(key)} 변경 취소" title="이 변경 취소">${window.icon ? window.icon("i-x") : "×"}</button></div>`;
      });
      html += `</div>`;
      const net = added - removed;
      html += `<div class="sim-balance">뺀 인원 <b>${removed}</b> · 넣은 인원 <b>${added}</b> · ` +
              (net > 0 ? `외부 투입 <b class="k-warn">${net}</b>` : net < 0 ? `남는 인원 <b>${-net}</b>` : `외부 투입 <b>0</b>`) +
              `</div>`;
    }

    const R = window.computeSummary(window.__packRowsReal, window.__pickRowsReal);
    const S = window.computeSummary(window.__packRows, window.__pickRows);
    html += `<div class="sim-sec-title">결과 비교 <span>실제 → 시뮬레이션</span></div><div class="sim-cmp">` +
      cmpRow("종합", stateText(R), stateText(S), (RANK[S.state] - RANK[R.state]) || (S.dangerN - R.dangerN)) +
      cmpRow("PACK 위험 PP", R.packRisk.length, S.packRisk.length, S.packRisk.length - R.packRisk.length) +
      cmpRow("PACK 필요 HC", R.totalExtraHC, S.totalExtraHC, S.totalExtraHC - R.totalExtraHC) +
      cmpRow("PACK 부족 Unit", R.totalShortage.toLocaleString(), S.totalShortage.toLocaleString(), S.totalShortage - R.totalShortage) +
      cmpRow("PICK 위험 층", R.pickDanger.length, S.pickDanger.length, S.pickDanger.length - R.pickDanger.length) +
      `</div>`;

    if (html !== lastPanelHTML) {   // 매초 재계산되므로 바뀐 경우에만 다시 그림 (클릭 중 버튼 교체 방지)
      body.innerHTML = html;
      lastPanelHTML = html;
    }
  }

  // ---------- 이벤트 ----------
  function bind() {
    const btn = $("simBtn");
    if (btn) btn.addEventListener("click", () => (state.active ? exit(false) : enter()));
    const applyBtn = $("simApply"), resetBtn = $("simReset"), exitBtn = $("simExit");
    if (applyBtn) applyBtn.addEventListener("click", applyToReal);
    if (resetBtn) resetBtn.addEventListener("click", clearAll);
    if (exitBtn) exitBtn.addEventListener("click", () => exit(false));

    document.addEventListener("click", (e) => {
      const b = e.target.closest(".sim-btn");
      if (b) {
        const tr = b.closest("tr");
        const [scope, key] = keyOf(tr);
        setSimHC(scope, key, simHC(scope, key) + Number(b.dataset.simDir));
        recompute();
        return;
      }
      const x = e.target.closest("[data-sim-clear]");
      if (x) {
        const [scope, ...rest] = x.dataset.simClear.split("|");
        delete state.deltas[scope][rest.join("|")];
        recompute();
        return;
      }
      const mv = e.target.closest(".move[data-sim-to]");
      if (mv) applyMove(mv.dataset);
    });

    // 시뮬 입력칸 이벤트는 캡처 단계에서 처리하고 전파를 막아, 공유 동기화 리스너(bindInputs)에 닿지 않게 한다
    const onSimInput = (e) => {
      if (!e.target.classList || !e.target.classList.contains("sim-input")) return;
      e.stopPropagation();
      if (e.type !== "input") return;
      const tr = e.target.closest("tr");
      const [scope, key] = keyOf(tr);
      const v = parseInt(e.target.value, 10);
      setSimHC(scope, key, Number.isFinite(v) ? v : realHC(tr));
      recompute();
    };
    document.addEventListener("input", onSimInput, true);
    document.addEventListener("change", onSimInput, true);
  }

  window.Sim = {
    isOn: () => state.active && !state.suspended,
    delta: (scope, key) => (state.active && !state.suspended ? (state.deltas[scope][key] || 0) : 0),
    paintRow,
    renderPanel,
    enter,
    exit,
    // 실제 값 기준으로 잠시 계산해야 할 때 (CSV 내보내기 등)
    withSuspended(fn) {
      if (!state.active) return fn();
      state.suspended = true;
      recompute();
      try { return fn(); }
      finally { state.suspended = false; recompute(); }
    }
  };
  window.initSim = bind;
})();
