// ============== PACK 렌더 / 계산 ==============

const PACK_COLS = [
  { label: "PP",                            width: "10%" },
  { label: "전 타임<br/>출고량",            width: "8%"  },
  { label: "전 타임<br/>출고 인원",         width: "7%"  },
  { label: "현 인원",                       width: "9%"  },
  { label: "HTP",                           width: "6%"  },
  { label: "Exsd 10분전<br/>예상 Capa",     width: "10%" },
  { label: "Exsd Backlog",                  width: "9%"  },
  { label: "All Exsd<br/>Backlog",          width: "9%"  },
  { label: "리스크 유/무",                  width: "21%" },
  { label: "예상 완료 시간",                width: "11%" }
];

const PACK_FIELDS = ["prevQty", "prevHC", "currHC", "htp", "backlog", "allBacklog"];

// 행 id 만들기 (PP 이름 정규화)
function ppId(name) {
  return "pack_" + name.replace(/[^\w가-힣]/g, "_");
}

// ============== PP 순서 (사용자별 · localStorage) ==============
// 순서는 화면 배치일 뿐이라 공유(Firestore)하지 않는다. 행은 PP 이름으로 찾으므로 순서와 무관하게 동기화된다.
const PACK_ORDER_KEY = "checkrisk_pack_order";   // { 그룹명: [PP, ...] }

function loadPackOrders() {
  try {
    const o = JSON.parse(localStorage.getItem(PACK_ORDER_KEY) || "{}");
    return (o && typeof o === "object" && !Array.isArray(o)) ? o : {};
  } catch (e) { return {}; }
}
// order가 null이면 저장값 삭제 (= 기본 순서)
function savePackOrder(groupName, order) {
  const all = loadPackOrders();
  if (order) all[groupName] = order;
  else delete all[groupName];
  try {
    if (Object.keys(all).length) localStorage.setItem(PACK_ORDER_KEY, JSON.stringify(all));
    else localStorage.removeItem(PACK_ORDER_KEY);
  } catch (e) {}
}
// 저장된 순서 중 지금도 있는 PP는 그 순서대로, config에 새로 생긴 PP는 뒤에 붙인다
function orderedPps(group) {
  const saved = loadPackOrders()[group.name];
  if (!Array.isArray(saved)) return group.pps.slice();
  const out = [];
  saved.forEach(pp => { if (group.pps.includes(pp) && !out.includes(pp)) out.push(pp); });
  group.pps.forEach(pp => { if (!out.includes(pp)) out.push(pp); });
  return out;
}
function sameOrder(a, b) {
  return a.length === b.length && a.every((pp, i) => pp === b[i]);
}
// 표의 행(PP 행 + 바로 아래 설명 행)을 order 순서로 다시 붙인다 — 입력값·포커스·시뮬 표시는 그대로 유지
function applyPackOrder(wrap, order) {
  const tbody = wrap.querySelector(".pack-table tbody");
  if (!tbody) return;
  const rows = {};
  tbody.querySelectorAll("tr[data-pp]").forEach(tr => { rows[tr.dataset.pp] = tr; });
  order.forEach(pp => {
    const tr = rows[pp];
    if (!tr) return;
    const desc = tr.nextElementSibling;
    tbody.appendChild(tr);
    if (desc && desc.classList.contains("pack-desc-row")) tbody.appendChild(desc);
  });
}
// 방금 옮긴 행을 잠깐 강조
function flashPackRow(wrap, pp) {
  const tr = [...wrap.querySelectorAll("tr[data-pp]")].find(t => t.dataset.pp === pp);
  if (!tr) return;
  tr.classList.remove("order-flash");
  void tr.offsetWidth;                         // 애니메이션 재시작
  tr.classList.add("order-flash");
  tr.addEventListener("animationend", () => tr.classList.remove("order-flash"), { once: true });
}

function buildOrderPanel(id) {
  const panel = document.createElement("div");
  panel.className = "order-panel";
  panel.id = id;
  panel.hidden = true;
  panel.innerHTML =
    `<ol class="order-list" aria-label="PP 순서"></ol>` +
    `<div class="order-side">` +
      `<div class="order-hint"><b>끌어서 놓거나</b> 화살표로 PP 순서를 바꾸세요.<br/>` +
      `바꾼 순서는 <b>이 브라우저에만</b> 저장되며 다른 사람 화면에는 영향이 없습니다.</div>` +
      `<div class="order-actions">` +
        `<button type="button" class="order-action" data-order-act="reset">기본 순서로</button>` +
        `<button type="button" class="order-action primary" data-order-act="done">완료</button>` +
      `</div>` +
    `</div>`;
  return panel;
}

// 그룹 하나의 순서 편집 (버튼 → 패널 열기, 드래그/화살표 → 표 즉시 반영 + 저장)
function setupPackOrder(group, wrap, btn, panel) {
  const list = panel.querySelector(".order-list");
  const resetBtn = panel.querySelector('[data-order-act="reset"]');
  let order = orderedPps(group);
  let dragging = null;

  const syncState = () => {
    const custom = !sameOrder(order, group.pps);
    btn.classList.toggle("custom", custom);
    resetBtn.disabled = !custom;
  };

  // focusPp/focusDir: 화살표로 옮긴 뒤 같은 항목의 버튼에 포커스 유지 (키보드로 연달아 이동 가능)
  const render = (focusPp, focusDir) => {
    list.innerHTML = "";
    order.forEach((pp, i) => {
      const li = document.createElement("li");
      li.className = "order-item";
      li.draggable = true;
      li.dataset.pp = pp;
      li.innerHTML =
        `<span class="order-grip" aria-hidden="true">${window.icon("i-grip")}</span>` +
        `<span class="order-idx">${i + 1}</span>` +
        `<span class="order-name"></span>` +
        `<button type="button" class="order-move up" data-dir="-1">${window.icon("i-chevron")}</button>` +
        `<button type="button" class="order-move down" data-dir="1">${window.icon("i-chevron")}</button>`;
      li.querySelector(".order-name").textContent = pp;
      const up = li.querySelector(".up"), down = li.querySelector(".down");
      up.disabled = i === 0;
      down.disabled = i === order.length - 1;
      up.title = `${pp} 위로`;   up.setAttribute("aria-label", up.title);
      down.title = `${pp} 아래로`; down.setAttribute("aria-label", down.title);
      list.appendChild(li);
    });
    syncState();
    if (focusPp) {
      const li = [...list.children].find(el => el.dataset.pp === focusPp);
      if (li) {
        const pref = li.querySelector(focusDir < 0 ? ".up" : ".down");
        const alt  = li.querySelector(focusDir < 0 ? ".down" : ".up");
        (pref.disabled ? alt : pref).focus();
      }
    }
  };

  const commit = (next, movedPp, focusDir) => {
    if (!sameOrder(next, order)) {
      order = next;
      applyPackOrder(wrap, order);
      savePackOrder(group.name, sameOrder(order, group.pps) ? null : order);
      if (movedPp) flashPackRow(wrap, movedPp);
    }
    render(focusDir ? movedPp : null, focusDir);
  };

  const setOpen = (open) => {
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) render();
  };

  btn.addEventListener("click", () => setOpen(panel.hidden));

  panel.addEventListener("click", (e) => {
    const mv = e.target.closest(".order-move");
    if (mv) {
      const pp = mv.closest(".order-item").dataset.pp;
      const dir = +mv.dataset.dir;
      const i = order.indexOf(pp), j = i + dir;
      if (i < 0 || j < 0 || j >= order.length) return;
      const next = order.slice();
      [next[i], next[j]] = [next[j], next[i]];
      commit(next, pp, dir);
      return;
    }
    const act = e.target.closest("[data-order-act]");
    if (!act) return;
    if (act.dataset.orderAct === "done") {
      setOpen(false);
      btn.focus();
    } else if (act.dataset.orderAct === "reset") {
      commit(group.pps.slice());
      if (window.showToast) window.showToast(`${group.name} 순서를 기본으로 되돌렸습니다`, "ok");
    }
  });
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { setOpen(false); btn.focus(); }
  });

  // 드래그 앤 드롭 — 목록 안에서 항목을 끌면 바로 자리가 바뀌고, 놓으면 표에 반영
  list.addEventListener("dragstart", (e) => {
    const li = e.target.closest(".order-item");
    if (!li) return;
    dragging = li;
    li.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", li.dataset.pp); } catch (err) {}
  });
  list.addEventListener("dragover", (e) => {
    if (!dragging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const over = e.target.closest(".order-item");
    if (!over || over === dragging) return;
    const r = over.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    list.insertBefore(dragging, after ? over.nextSibling : over);
  });
  list.addEventListener("drop", (e) => { if (dragging) e.preventDefault(); });
  list.addEventListener("dragend", () => {
    if (!dragging) return;
    const moved = dragging.dataset.pp;
    dragging.classList.remove("dragging");
    dragging = null;
    commit([...list.children].map(li => li.dataset.pp), moved);
  });

  syncState();
}

// 초기 렌더
window.renderPackTables = function () {
  const root = document.getElementById("packGroups");
  root.innerHTML = "";

  window.PACK_GROUPS.forEach(group => {
    const wrap = document.createElement("div");
    wrap.className = "pack-group";
    wrap.dataset.captureGroup = group.name;
    wrap.id = "packGroup_" + group.name.replace(/[^\w가-힣]/g, "_");

    const title = document.createElement("div");
    title.className = "pack-group-title";

    const titleInner = document.createElement("span");
    titleInner.className = "pack-group-title-inner";

    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "group-collapse-btn";
    collapseBtn.dataset.collapseGroup = group.name;
    collapseBtn.innerHTML = window.icon("i-chevron");
    titleInner.appendChild(collapseBtn);

    const titleText = document.createElement("span");
    titleText.className = "group-name";
    titleText.textContent = group.name;
    titleInner.appendChild(titleText);

    const titleMeta = document.createElement("span");
    titleMeta.className = "group-meta";
    titleMeta.textContent = `${group.pps.length} PP`;
    titleInner.appendChild(titleMeta);

    // 그룹 상태 배지 (위험 n / 안전) — recomputePack에서 갱신. 접힌 상태에서도 한눈에 확인
    const titleStatus = document.createElement("span");
    titleStatus.className = "group-status";
    titleStatus.dataset.groupStatus = "";
    titleInner.appendChild(titleStatus);
    title.appendChild(titleInner);

    const grpActions = document.createElement("span");
    grpActions.className = "group-actions";

    const orderPanelId = wrap.id + "_order";
    const grpOrderBtn = document.createElement("button");
    grpOrderBtn.type = "button";
    grpOrderBtn.className = "order-btn";
    grpOrderBtn.title = `${group.name} PP 순서 변경 (이 브라우저에만 저장)`;
    grpOrderBtn.setAttribute("aria-expanded", "false");
    grpOrderBtn.setAttribute("aria-controls", orderPanelId);
    grpOrderBtn.innerHTML = `${window.icon("i-reorder")}<span>순서</span>`;
    grpActions.appendChild(grpOrderBtn);

    const grpResetBtn = document.createElement("button");
    grpResetBtn.type = "button";
    grpResetBtn.className = "reset-btn";
    grpResetBtn.dataset.resetGroup = group.name;
    grpResetBtn.title = `${group.name} 입력값 초기화`;
    grpResetBtn.innerHTML = `${window.icon("i-trash")}<span>초기화</span>`;
    grpActions.appendChild(grpResetBtn);

    const grpCapBtn = document.createElement("button");
    grpCapBtn.type = "button";
    grpCapBtn.className = "capture-btn capture-btn-sm";
    grpCapBtn.dataset.target = wrap.id;
    grpCapBtn.dataset.includeHeader = "true";
    grpCapBtn.title = `${group.name} 캡처 → 클립보드`;
    grpCapBtn.innerHTML = `${window.icon("i-copy")}<span>캡처 복사</span>`;
    grpActions.appendChild(grpCapBtn);

    title.appendChild(grpActions);

    wrap.appendChild(title);

    const orderPanel = buildOrderPanel(orderPanelId);
    wrap.appendChild(orderPanel);

    const body = document.createElement("div");
    body.className = "pack-group-body";
    wrap.appendChild(body);

    const tbl = document.createElement("table");
    tbl.className = "pack-table";

    // colgroup for fixed column widths
    const cg = document.createElement("colgroup");
    PACK_COLS.forEach(c => {
      const col = document.createElement("col");
      col.style.width = c.width;
      cg.appendChild(col);
    });
    tbl.appendChild(cg);

    // thead
    const thead = document.createElement("thead");
    const trh = document.createElement("tr");
    PACK_COLS.forEach(c => {
      const th = document.createElement("th");
      th.innerHTML = c.label;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    tbl.appendChild(thead);

    // tbody
    const tbody = document.createElement("tbody");
    orderedPps(group).forEach(pp => {
      const tr = document.createElement("tr");
      tr.id = ppId(pp);
      tr.dataset.pp = pp;
      tr.dataset.group = group.name;

      // PP 셀
      const ppTd = document.createElement("td");
      ppTd.className = "pp-cell";
      ppTd.textContent = pp;
      tr.appendChild(ppTd);

      // 입력 칸: 전 타임 출고량, 전 타임 출고 인원, 현 인원, HTP
      ["prevQty", "prevHC", "currHC", "htp"].forEach(field => {
        const td = document.createElement("td");
        if (field === "currHC") td.className = "hc-cell";   // 시뮬레이션 스테퍼 자리
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.dataset.field = field;
        input.placeholder = "-";
        td.appendChild(input);
        tr.appendChild(td);
      });

      // 자동 계산 칸: Exsd 10분전 출고 예상 Capa
      const capaTd = document.createElement("td");
      capaTd.className = "computed muted";
      capaTd.dataset.cell = "capa";
      capaTd.textContent = "—";
      tr.appendChild(capaTd);

      // 입력 칸: Exsd Backlog, All Exsd Backlog
      ["backlog", "allBacklog"].forEach(field => {
        const td = document.createElement("td");
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.dataset.field = field;
        input.placeholder = "-";
        td.appendChild(input);
        tr.appendChild(td);
      });

      // 리스크 셀 (자동)
      const riskTd = document.createElement("td");
      riskTd.className = "risk-cell";
      riskTd.dataset.cell = "risk";
      riskTd.textContent = "—";
      tr.appendChild(riskTd);

      // 예상 완료 시간 셀 (자동)
      const etaTd = document.createElement("td");
      etaTd.className = "eta-cell computed muted";
      etaTd.dataset.cell = "eta";
      etaTd.textContent = "—";
      tr.appendChild(etaTd);

      tbody.appendChild(tr);

      // 설명 행 (전체 칼럼 span) — '상세 분석' 스위치로 숨김 가능
      const trDesc = document.createElement("tr");
      trDesc.className = "pack-desc-row";
      const descTd = document.createElement("td");
      descTd.colSpan = PACK_COLS.length;
      descTd.className = "pack-row-desc";
      descTd.dataset.cell = "desc";
      descTd.textContent = "수치를 입력하면 자동 분석이 표시됩니다.";
      trDesc.appendChild(descTd);
      tbody.appendChild(trDesc);
    });

    tbl.appendChild(tbody);
    body.appendChild(tbl);
    root.appendChild(wrap);

    setupPackOrder(group, wrap, grpOrderBtn, orderPanel);

    // 접힘 상태 복원
    const stored = localStorage.getItem("checkrisk_pack_collapsed_" + group.name);
    setGroupCollapsed(wrap, collapseBtn, stored === "1");
    collapseBtn.addEventListener("click", () => {
      const next = !wrap.classList.contains("collapsed");
      setGroupCollapsed(wrap, collapseBtn, next);
      localStorage.setItem("checkrisk_pack_collapsed_" + group.name, next ? "1" : "0");
    });
  });
};

function setGroupCollapsed(wrap, btn, collapsed) {
  wrap.classList.toggle("collapsed", collapsed);
  const label = collapsed ? "펼치기" : "접기";
  btn.title = `${wrap.dataset.captureGroup} ${label}`;
  btn.setAttribute("aria-label", `${wrap.dataset.captureGroup} ${label}`);
  btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
}

// 한 행 데이터 읽기 — useSim이면 가상 배치 시뮬레이션의 현 인원 차이(±n)를 더한다
function readPackRow(tr, useSim = true) {
  const r = { pp: tr.dataset.pp, group: tr.dataset.group };
  PACK_FIELDS.forEach(f => {
    const el = tr.querySelector(`input[data-field="${f}"]`);
    const v = el ? parseFloat(el.value) : NaN;
    r[f] = isFinite(v) ? v : 0;
    r[f + "_has"] = el && el.value !== "";
  });
  r.currHCReal = r.currHC;
  const d = (useSim && window.Sim) ? window.Sim.delta("pack", r.pp) : 0;
  if (d) {
    r.currHC = Math.max(0, r.currHC + d);
    r.currHC_has = true;
  }
  return r;
}

// 운영 중인 PP = HTP가 있고 현 인원이 있는 행. 시뮬레이션으로 인원을 모두 뺀 행도 실제 인원이 있으면
// 운영 중으로 본다 (빼면 위험·충원 대상에서 사라지는 착시 방지). 시뮬 밖에서는 currHCReal === currHC.
function packOperating({ row }) {
  return row.htp > 0 && (row.currHC > 0 || row.currHCReal > 0);
}

// 시뮬레이션 중 바뀐 행의 '실제 값 기준' 결과 한 줄 (예상 완료 칸 아래)
function packSimWasHTML(realCalc, anyInput) {
  if (!realCalc) return "";
  const eta = realCalc.etaClock ? window.hhmm(realCalc.etaClock) : "—";
  const risk = anyInput ? (realCalc.shortage > 0 ? " · 위험" : " · 안전") : "";
  return `<span class="sim-was">실제 ${eta}${risk}</span>`;
}

// 한 행 계산
function computePackRow(row, remainH_to_pre_exsd, preExsd, now) {
  const { currHC, htp, backlog, allBacklog } = row;
  const h = Math.max(0, remainH_to_pre_exsd);
  const ratePerH = currHC * htp;                       // 시간당 처리량 (Unit/h)
  const expectedCapa = Math.round(ratePerH * h);
  const shortage = Math.max(0, backlog - expectedCapa);
  let extraHC = 0;
  if (shortage > 0) {
    if (h > 0 && htp > 0) extraHC = Math.ceil(shortage / (htp * h));
    else if (htp > 0)     extraHC = Math.ceil(shortage / htp);
    else                  extraHC = 0;
  }
  const slack = expectedCapa - backlog;
  const allBacklogHours = ratePerH > 0 ? allBacklog / ratePerH : Infinity;

  // ETA: 현 인원으로 backlog 처리 완료 시각
  let etaClock = null, marginMin = -Infinity, etaStatus = "idle";
  if (ratePerH > 0 && backlog > 0) {
    const etaMin = (backlog / ratePerH) * 60;
    etaClock = window.addMinutes(now, etaMin);
    marginMin = window.diffMin(preExsd, etaClock);
    if      (marginMin >= 5)  etaStatus = "safe";
    else if (marginMin >= 0)  etaStatus = "warn";
    else                      etaStatus = "danger";
  } else if (ratePerH > 0 && backlog === 0) {
    etaClock = now;
    marginMin = window.diffMin(preExsd, now);
    etaStatus = "safe";
  }

  return { expectedCapa, shortage, extraHC, slack, ratePerH, allBacklogHours,
           remainH: h, preExsd, etaClock, marginMin, etaStatus };
}

// 렌더 한 행 업데이트 (realCalc: 시뮬레이션 중 바뀐 행이면 실제 값 기준 계산 결과)
function updatePackRowUI(tr, row, calc, realCalc) {
  const capaCell = tr.querySelector('[data-cell="capa"]');
  const riskCell = tr.querySelector('[data-cell="risk"]');
  const etaCell  = tr.querySelector('[data-cell="eta"]');
  // 설명행은 다음 tr
  const descRow = tr.nextElementSibling;
  const descCell = descRow ? descRow.querySelector('[data-cell="desc"]') : null;

  const anyInput = PACK_FIELDS.some(f => row[f + "_has"]);

  if (calc.remainH <= 0 || (row.currHC === 0 && row.htp === 0)) {
    capaCell.innerHTML = anyInput ? "0" : "—";
    capaCell.classList.toggle("muted", !anyInput);
  } else {
    capaCell.innerHTML = `<b>${calc.expectedCapa.toLocaleString()}</b>`;
    capaCell.classList.remove("muted");
  }

  // 예상 완료 시간 컬럼
  etaCell.className = "eta-cell computed";
  if (calc.etaClock) {
    const cls = calc.etaStatus === "danger" ? "danger" : calc.etaStatus === "warn" ? "warn" : "safe";
    etaCell.classList.add(cls);
    const sign = calc.marginMin >= 0
      ? `Exsd 10분전 −${calc.marginMin}분`
      : `Exsd 10분전 +${Math.abs(calc.marginMin)}분 지연`;
    etaCell.innerHTML = `<span class="dual-line"><b>${window.hhmm(calc.etaClock)}</b><span class="sub">${sign}</span></span>` +
                        packSimWasHTML(realCalc, anyInput);
  } else {
    etaCell.classList.add("muted");
    etaCell.innerHTML = "—" + packSimWasHTML(realCalc, anyInput);
  }

  if (!anyInput) {
    riskCell.className = "risk-cell";
    riskCell.textContent = "—";
    if (descCell) {
      descCell.className = "pack-row-desc";
      descCell.textContent = "수치를 입력하면 자동 분석이 표시됩니다.";
    }
    return;
  }

  const ratePerHTxt = `${calc.ratePerH.toLocaleString()} Unit/h`;
  const remainTxt = `${formatHoursMin(calc.remainH)}`;       // 예: 1시간 35분
  const preExsdTxt = calc.preExsd ? window.hhmm(calc.preExsd) : "";
  const allBacklogTime = isFinite(calc.allBacklogHours) ? formatHoursMin(calc.allBacklogHours) : "—";

  const capaTxt = calc.expectedCapa.toLocaleString();
  const allBacklogTxt = row.allBacklog.toLocaleString();
  // desc 공통 줄: 헤더 칩 · 처리 능력 · 누적 All Backlog(있을 때만)
  const headerChip = `<span class="basis">Exsd 10분전 ${preExsdTxt} 기준</span>`;
  const capacityLine =
    `<span class="dl">현 인원 <b>${row.currHC}명</b> × HTP <b>${row.htp}</b> = <b>${ratePerHTxt}</b> · 잔여 <b>${remainTxt}</b> → <b>${capaTxt} Unit</b> 출고</span>`;
  const allBacklogLine = row.allBacklog > 0
    ? `<span class="dl sub2">누적 All Backlog <b>${allBacklogTxt}</b> → 현 인원 그대로 약 <b>${allBacklogTime}</b></span>`
    : "";
  // 줄들을 .desc-inner 로 감싸 "블록은 가운데, 내부 줄은 같은 좌측 기준선"으로 정렬
  const wrapDesc = (verdictLine) =>
    `<span class="desc-inner">${headerChip}${capacityLine}${verdictLine}${allBacklogLine}</span>`;

  if (calc.shortage > 0) {
    riskCell.className = "risk-cell risk-on";
    riskCell.innerHTML =
      `<span class="risk-badge">` +
        `<span class="rb-row"><span class="pill danger">위험</span>` +
        `<span class="rb-main"><b>${calc.shortage.toLocaleString()} Unit</b> 부족</span></span>` +
        `<span class="rb-sub"><b>+${calc.extraHC} HC</b> 필요 · 10분전 ${preExsdTxt} 기준</span>` +
      `</span>`;
    if (descCell) {
      descCell.className = "pack-row-desc has-risk";
      descCell.innerHTML = wrapDesc(
        `<span class="dl">Backlog <b>${row.backlog.toLocaleString()}</b> → <b class="k-risk">${calc.shortage.toLocaleString()} Unit 부족</b> · <b class="k-risk">+${calc.extraHC} HC</b> 투입 시 마감</span>`
      );
    }
  } else {
    riskCell.className = "risk-cell risk-off";
    const slackTxt = calc.slack > 0 ? `여유 <b>${calc.slack.toLocaleString()}</b> Unit` : "동률";
    riskCell.innerHTML =
      `<span class="risk-badge"><span class="rb-row"><span class="pill safe">안전</span>` +
      `<span class="rb-main">${slackTxt}</span></span></span>`;
    if (descCell) {
      descCell.className = "pack-row-desc";
      descCell.innerHTML = wrapDesc(
        `<span class="dl">Backlog <b>${row.backlog.toLocaleString()}</b> 대비 ` +
        (calc.slack > 0 ? `<b class="k-ok">+${calc.slack.toLocaleString()} Unit 여유</b>` : `동률`) +
        `</span>`
      );
    }
  }
}

// ============== 🤖 AI 가이드 ==============
function renderAIGuide(rows, now, preExsd) {
  const body = document.getElementById("aiGuideBody");
  if (!body) return;

  const usable = rows.filter(packOperating);
  if (usable.length === 0) {
    body.innerHTML = `<div class="muted">현 인원·HTP를 가진 PP가 없습니다. 값을 입력하면 AI가 운영안을 제시합니다.</div>`;
    return;
  }

  // 1) 부족/여유 분리
  const shortages = usable
    .filter(({ calc }) => calc.shortage > 0)
    .map(({ row, calc }) => ({ row, calc }))
    .sort((a, b) => b.calc.shortage - a.calc.shortage);

  const slacks = usable
    .filter(({ calc, row }) => calc.slack > 0 && row.currHC > 1)
    .map(({ row, calc }) => {
      const h = Math.max(0.01, calc.remainH);
      let freeHC = Math.floor(calc.slack / (row.htp * h));
      freeHC = Math.min(freeHC, Math.max(0, Math.floor(row.currHC / 2)));
      return { row, calc, freeHC };
    })
    .filter(s => s.freeHC > 0)
    .sort((a, b) => b.freeHC - a.freeHC);

  // 2) 전체 합계
  const totalAll = rows.reduce((s, x) => s + (x.row.allBacklog || 0), 0);
  const totalCurrHC = usable.reduce((s, x) => s + x.row.currHC, 0);
  const weightedHTP = totalCurrHC > 0
    ? usable.reduce((s, x) => s + x.row.htp * x.row.currHC, 0) / totalCurrHC
    : 0;
  const totalRate = usable.reduce((s, x) => s + x.calc.ratePerH, 0);
  const allHours = totalRate > 0 ? totalAll / totalRate : Infinity;

  // 다음 Exsd부터 마지막 Exsd까지의 가용 시간 (대략 — 다음 Exsd 기준 표시)
  const minToPreExsd = Math.max(0, window.diffMin(preExsd, now));

  let html = "";

  // === 섹션 1: 즉시 조치 (Exsd 10분전 마감) ===
  html += `<div class="gi-section"><div class="gi-section-title">즉시 조치<span class="gi-meta">Exsd 10분전 ${window.hhmm(preExsd)} 기준</span></div>`;
  if (shortages.length === 0) {
    html += `<div class="gi-item"><span class="k-ok">전 PP 마감 여유 확보</span> — 별도 충원 불필요.</div>`;
  } else {
    shortages.slice(0, 3).forEach((sh, idx) => {
      const rank = `<span class="rank r${idx + 1}">${idx + 1}</span><b>${idx === 0 ? "1순위 (긴급)" : `${idx + 1}순위`}</b>`;
      html += `<div class="gi-item ranked">${rank}: <span class="pp-chip">${sh.row.pp}</span> ` +
              `<span class="k-risk">${sh.calc.shortage.toLocaleString()} Unit 부족</span> → ` +
              `<b>+${sh.calc.extraHC} HC</b> 필요`;

      // 어디서 가져올지 추천 (그리디)
      let need = sh.calc.extraHC;
      const picks = [];
      slacks.forEach(sl => {
        if (need <= 0) return;
        if (sl.freeHC <= 0) return;
        const move = Math.min(need, sl.freeHC);
        picks.push({ from: sl.row.pp, hc: move });
        sl._reserved = (sl._reserved || 0) + move; // 임시 예약 (다른 부족 PP와 중복 회피)
        sl.freeHC -= move;
        need -= move;
      });
      if (picks.length > 0) {
        const moves = picks.map(p => `<span class="pp-chip">${p.from}</span> → <b>${p.hc} HC</b>`).join(", ");
        html += `<div class="gi-sub">↳ 이동 추천: ${moves}${need > 0 ? `, <span class="k-warn">외부 ${need} HC 추가 필요</span>` : ""}</div>`;
      } else {
        html += `<div class="gi-sub">↳ 내부 여유 PP 없음 — <span class="k-warn">외부 ${need} HC 투입 필요</span></div>`;
      }
      html += `</div>`;
    });
  }
  html += `</div>`;

  // === 섹션 2: All Exsd Backlog 운영 시야 ===
  if (totalAll > 0) {
    html += `<div class="gi-section"><div class="gi-section-title">All Exsd Backlog 운영 시야</div>`;
    html += `<div class="gi-item">총 PACK All Backlog <b>${totalAll.toLocaleString()} Unit</b> · 현 PACK 가용 인원 <b>${totalCurrHC}명</b> · 평균 HTP <b>${Math.round(weightedHTP)}</b> → 시간당 <b>${Math.round(totalRate).toLocaleString()} Unit/h</b>.</div>`;
    if (isFinite(allHours)) {
      html += `<div class="gi-item">현 인원 그대로면 All Backlog 처리에 <b>약 ${formatHoursMin(allHours)}</b> 소요 예상.`;
      // 다음 Exsd가 아닌 그 이후 작업도 포함되므로 단순히 다음 Exsd까지의 비교는 부정확.
      // 그래도 다음 Exsd 기준 가용 시간과 비교
      const allMin = Math.round(allHours * 60);
      if (allMin <= minToPreExsd) {
        html += ` <span class="k-ok">⇒ 다음 Exsd 안에 전량 처리 가능.</span>`;
      } else {
        html += ` <span class="k-warn">⇒ 다음 Exsd(10분전) 안에 전량 처리는 어려움. 누적 작업 분산 필요.</span>`;
      }
      html += `</div>`;
    }
    // 카테고리별 분포
    const groupAgg = {};
    rows.forEach(({ row, calc }) => {
      if (!groupAgg[row.group]) groupAgg[row.group] = { all: 0, rate: 0, hc: 0 };
      groupAgg[row.group].all  += row.allBacklog || 0;
      groupAgg[row.group].rate += calc.ratePerH;
      groupAgg[row.group].hc   += row.currHC;
    });
    const segs = Object.entries(groupAgg)
      .filter(([_, v]) => v.all > 0 || v.hc > 0)
      .map(([g, v]) => {
        const h = v.rate > 0 ? v.all / v.rate : 0;
        return `<span class="pp-chip">${g}</span> ${v.all.toLocaleString()}U · ${v.hc}명 · 시간당 ${Math.round(v.rate).toLocaleString()}/h (${v.all > 0 ? formatHoursMin(h) : "—"})`;
      });
    if (segs.length) {
      html += `<div class="gi-item">카테고리 분포: ${segs.join(" · ")}</div>`;
    }
  }
  html += `</div>`;

  // === 섹션 3: 권장 운영안 ===
  html += `<div class="gi-section"><div class="gi-section-title">권장 운영안</div>`;
  if (shortages.length > 0) {
    const top = shortages[0];
    html += `<div class="gi-item"><b>① 1차 액션</b> — 즉시 <span class="pp-chip">${top.row.pp}</span> 충원 우선 처리. 보강 후 마감 ETA 재확인.</div>`;
  } else {
    html += `<div class="gi-item"><b>① 현 상태 유지</b> — 모든 PP 마감 여유 확보. 인원 재배치 불필요.</div>`;
  }
  if (slacks.length > 0 && shortages.length > 0) {
    const donors = slacks.slice(0, 2).map(s => `<span class="pp-chip">${s.row.pp}</span>(여유 ${s.freeHC + (s._reserved||0)}명)`).join(", ");
    html += `<div class="gi-item"><b>② 인원 재배치</b> — ${donors}는 현재 마감 여유가 있어 충원 자원으로 활용 권장.</div>`;
  }
  if (totalAll > 0 && isFinite(allHours)) {
    const allMin = Math.round(allHours * 60);
    if (allMin > minToPreExsd) {
      html += `<div class="gi-item"><b>③ 누적 분산</b> — All Backlog가 다음 Exsd 한 타임 내 처리 불가. 다음 타임으로 일부 이월/분산 처리 또는 추가 인력 투입 고려.</div>`;
    } else {
      html += `<div class="gi-item"><b>③ 마감 안정</b> — 다음 Exsd 내 All Backlog 처리 가능. 현 운영 유지하며 모니터링.</div>`;
    }
  }
  html += `</div>`;

  body.innerHTML = html;
}

// hours(소수) → "X시간 Y분" 또는 "Y분"
function formatHoursMin(hours) {
  if (!isFinite(hours) || hours < 0) return "—";
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

// PACK 전체 재계산
window.recomputePack = function () {
  const now = new Date();
  const { date: nextExsd } = window.getActiveExsd(now);
  const preExsd = new Date(nextExsd.getTime() - window.THRESHOLDS.PACK_PRE_EXSD_MIN * 60000);
  const remainH = Math.max(0, window.diffHour(preExsd, now));

  const simOn = !!(window.Sim && window.Sim.isOn());
  const rows = [];
  const realRows = [];
  document.querySelectorAll("#packGroups tr[data-pp]").forEach(tr => {
    const row = readPackRow(tr, true);
    const calc = computePackRow(row, remainH, preExsd, now);
    let realCalc = null;
    if (simOn) {
      // 시뮬레이션 중에는 실제 값 기준도 함께 계산 (비교 패널 · '실제 …' 줄)
      const realRow = readPackRow(tr, false);
      realCalc = computePackRow(realRow, remainH, preExsd, now);
      realRows.push({ tr, row: realRow, calc: realCalc });
    }
    const changed = simOn && row.currHC !== row.currHCReal;
    updatePackRowUI(tr, row, calc, changed ? realCalc : null);
    if (simOn) window.Sim.paintRow(tr, row.currHCReal, row.currHC);
    rows.push({ tr, row, calc });
  });
  window.__packRowsReal = simOn ? realRows : rows;

  renderPackRecommend(rows);
  renderAIGuide(rows, now, preExsd);
  renderGroupStatus(rows);

  // 종합 현황 요약 바에서 참조할 수 있도록 노출
  window.__packRows = rows;
  window.__packPreExsd = preExsd;
  if (window.refreshSummary) window.refreshSummary();
};

// ============== 그룹 제목 상태 배지 ==============
// 행 리스크 셀과 같은 기준(입력이 있고 부족 Unit > 0)으로 그룹별 위험 PP 수를 표시
function renderGroupStatus(rows) {
  document.querySelectorAll("#packGroups .pack-group").forEach(g => {
    const el = g.querySelector("[data-group-status]");
    if (!el) return;
    const groupRows = rows.filter(({ row }) => row.group === g.dataset.captureGroup);
    const entered = groupRows.filter(({ row }) => PACK_FIELDS.some(f => row[f + "_has"]));
    const risk = entered.filter(({ calc }) => calc.shortage > 0).length;
    if (entered.length === 0) {
      el.className = "group-status";
      el.textContent = "";
    } else if (risk > 0) {
      el.className = "group-status pill danger";
      el.textContent = `위험 ${risk}`;
    } else {
      el.className = "group-status pill safe";
      el.textContent = "안전";
    }
  });
}

// 추천 이동 한 줄 마크업 (PACK/PICK 공용). basis: 산정 기준 문구(선택)
// scope("pack"|"pick")를 주면 줄을 눌러 가상 배치 시뮬레이션에 그 이동을 넣을 수 있다
function moveRowHTML(from, to, hc, external, basis, scope) {
  const route = external
    ? `외부 추가 투입 <span class="mv-arrow">→</span> ${to}`
    : `${from} <span class="mv-arrow">→</span> ${to}`;
  const basisHTML = basis ? `<span class="mv-basis">${basis}</span>` : "";
  const attr = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const simAttrs = scope
    ? ` data-sim-scope="${scope}" data-sim-from="${external ? "" : attr(from)}" data-sim-to="${attr(to)}" data-sim-hc="${hc}"` +
      ` title="눌러서 시뮬레이션에 반영 (공유되지 않음)"`
    : "";
  return `<div class="move${external ? " external" : ""}"${simAttrs}>` +
           `<span class="mv-main"><span class="mv-route">${route}</span>${basisHTML}</span>` +
           `<span class="mv-hc">${external ? "+" : ""}${hc} HC</span>` +
         `</div>`;
}
window.moveRowHTML = moveRowHTML;

// 숫자 없이 안내만 하는 줄 (예: 마감 임박으로 충원 효과 제한)
function moveNoteHTML(to, text) {
  return `<div class="move note"><span class="mv-main"><span class="mv-route">${to}</span>` +
         `<span class="mv-basis">${text}</span></span></div>`;
}
window.moveNoteHTML = moveNoteHTML;

// ============== PACK 충원 추천 (카테고리 교차 허용) ==============
function renderPackRecommend(rows) {
  const list = document.getElementById("packRecommendList");

  // 입력 자체가 거의 없는 상태
  const anyEntered = rows.some(({ row }) => PACK_FIELDS.some(f => row[f + "_has"]));
  if (!anyEntered) {
    list.innerHTML = `<span class="muted">값을 입력하면 자동으로 추천이 표시됩니다.</span>`;
    return;
  }

  // 여유/부족 분리 — currHC와 htp가 모두 의미있는 행만 (HC>=1 필요, 시뮬로 0명이 된 행은 포함)
  const usable = rows.filter(packOperating);
  const shortages = usable
    .filter(({ calc }) => calc.shortage > 0)
    .map(({ row, calc }) => ({ row, calc, needHC: calc.extraHC }))
    .sort((a, b) => b.needHC - a.needHC);

  const slacks = usable
    .filter(({ calc, row }) => calc.slack > 0 && row.currHC > 1)
    // 여유 HC = floor(slack / (htp * remainH)), 최소 1, 단 본인 currHC-1 까지만
    .map(({ row, calc }) => {
      const h = Math.max(0.01, calc.remainH);
      let freeHC = Math.floor(calc.slack / (row.htp * h));
      // 보수적: 본인 인원의 절반 이하만 이동, 최소 1명은 양보 가능 시
      freeHC = Math.min(freeHC, Math.max(0, Math.floor(row.currHC / 2)));
      return { row, calc, freeHC };
    })
    .filter(s => s.freeHC > 0)
    .sort((a, b) => b.freeHC - a.freeHC);

  if (shortages.length === 0) {
    list.innerHTML = `<div class="rec-note ok">현재 입력 기준 PACK 전 PP가 안전 — 별도 충원 추천 없음.</div>`;
    return;
  }
  if (slacks.length === 0) {
    list.innerHTML =
      `<div class="rec-note warn">여유 PP가 없어 자체 충원이 불가합니다. ` +
      `<b>외부 인원 추가 투입 필요</b> — 총 부족 ${shortages.reduce((s, x) => s + x.calc.shortage, 0).toLocaleString()} Unit / ${shortages.reduce((s, x) => s + x.needHC, 0)} HC 추정.</div>`;
    return;
  }

  // 그리디 매칭
  const moves = [];
  for (const sh of shortages) {
    let need = sh.needHC;
    for (const sl of slacks) {
      if (need <= 0) break;
      if (sl.freeHC <= 0) continue;
      const move = Math.min(need, sl.freeHC);
      moves.push({ from: sl.row.pp, fromGroup: sl.row.group, to: sh.row.pp, toGroup: sh.row.group, hc: move });
      sl.freeHC -= move;
      need -= move;
    }
    if (need > 0) {
      moves.push({ from: "외부", fromGroup: "—", to: sh.row.pp, toGroup: sh.row.group, hc: need, external: true });
    }
  }

  list.innerHTML = moves.map(m => moveRowHTML(m.from, m.to, m.hc, m.external, undefined, "pack")).join("");
};
