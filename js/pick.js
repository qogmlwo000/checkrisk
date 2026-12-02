// ============== PICK 렌더 / 계산 ==============

const PICK_FIELDS = ["multi", "singu", "currHC", "htp"];

function floorId(name) {
  return "pick_" + name.replace(/[^\w가-힣]/g, "_");
}

const PICK_COL_WIDTHS = ["7%","10%","9%","9%","10%","8%","16%","9%","22%"];

window.renderPickTable = function () {
  const table = document.getElementById("pickTable");
  // colgroup (once)
  if (!table.querySelector("colgroup")) {
    const cg = document.createElement("colgroup");
    PICK_COL_WIDTHS.forEach(w => {
      const col = document.createElement("col");
      col.style.width = w;
      cg.appendChild(col);
    });
    table.insertBefore(cg, table.firstChild);
  }

  const tbody = document.getElementById("pickTbody");
  tbody.innerHTML = "";

  window.PICK_FLOORS.forEach(floor => {
    const tr = document.createElement("tr");
    tr.id = floorId(floor);
    tr.dataset.floor = floor;

    // Floor
    const fTd = document.createElement("td");
    fTd.className = "floor-cell";
    fTd.textContent = floor;
    tr.appendChild(fTd);

    // Exsd Backlog (자동)
    const ebTd = document.createElement("td");
    ebTd.className = "computed muted";
    ebTd.dataset.cell = "exsdBacklog";
    ebTd.textContent = "—";
    tr.appendChild(ebTd);

    // Backlog Multi, Singulation (입력)
    ["multi", "singu"].forEach(field => {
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

    // 현재 인원, 평균 HTP (입력)
    ["currHC", "htp"].forEach(field => {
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

    // 싱귤+멀티 예상 집품량 (자동)
    const epTd = document.createElement("td");
    epTd.className = "computed muted";
    epTd.dataset.cell = "expected";
    epTd.textContent = "—";
    tr.appendChild(epTd);

    // 리스크 유/무 (수동 select)
    const riskTd = document.createElement("td");
    const sel = document.createElement("select");
    sel.className = "risk-select";
    sel.dataset.field = "riskManual";
    ["-", "유", "무"].forEach(opt => {
      const o = document.createElement("option");
      o.value = opt;
      o.textContent = opt;
      sel.appendChild(o);
    });
    riskTd.appendChild(sel);
    tr.appendChild(riskTd);

    // 마감건 집품 예상 완료 시간 (자동)
    const etaTd = document.createElement("td");
    etaTd.className = "eta-cell computed muted";
    etaTd.dataset.cell = "eta";
    etaTd.textContent = "—";
    tr.appendChild(etaTd);

    tbody.appendChild(tr);
  });
};

// 한 행 데이터 읽기 — useSim이면 가상 배치 시뮬레이션의 현 인원 차이(±n)를 더한다
function readPickRow(tr, useSim = true) {
  const r = { floor: tr.dataset.floor };
  PICK_FIELDS.forEach(f => {
    const el = tr.querySelector(`input[data-field="${f}"]`);
    const v = el ? parseFloat(el.value) : NaN;
    r[f] = isFinite(v) ? v : 0;
    r[f + "_has"] = el && el.value !== "";
  });
  const sel = tr.querySelector('select[data-field="riskManual"]');
  r.riskManual = sel ? sel.value : "-";
  r.currHCReal = r.currHC;
  const d = (useSim && window.Sim) ? window.Sim.delta("pick", r.floor) : 0;
  if (d) {
    r.currHC = Math.max(0, r.currHC + d);
    r.currHC_has = true;
  }
  return r;
}

// 시뮬레이션 중 바뀐 행의 '실제 값 기준' 결과 한 줄 (예상 완료 칸 아래)
function pickSimWasHTML(realCalc) {
  if (!realCalc) return "";
  const c = realCalc.cur;
  const eta = c.etaClock ? window.hhmm(c.etaClock) : "—";
  const word = { danger: " · 위험", warn: " · 주의", safe: " · 안전" }[c.status] || "";
  return `<span class="sim-was">실제 ${eta}${word}</span>`;
}

function pickStatus(rate, backlog, marginMin, hasInput) {
  if (rate <= 0 || backlog <= 0) {
    return (backlog === 0 && hasInput) ? "safe" : "idle";
  }
  if (marginMin >= window.THRESHOLDS.PICK_SAFE_MIN) return "safe";
  if (marginMin >= window.THRESHOLDS.PICK_WARN_MIN) return "warn";
  return "danger";
}

// 특정 시작 시각(start) 기준 ETA/여유/예상 집품량 1세트 계산
function pickEtaFrom(start, rate, backlog, nextExsd, hasInput) {
  let etaMinutes = Infinity, etaClock = null, marginMin = -Infinity;
  if (rate > 0 && backlog > 0) {
    etaMinutes = (backlog / rate) * 60;
    etaClock = window.addMinutes(start, etaMinutes);
    marginMin = window.diffMin(nextExsd, etaClock);
  } else if (rate > 0 && backlog === 0) {
    etaMinutes = 0;
    etaClock = start;
    marginMin = window.diffMin(nextExsd, start);
  }
  const remainH = Math.max(0, window.diffHour(nextExsd, start));
  const expectedPick = Math.round(rate * remainH);
  const status = pickStatus(rate, backlog, marginMin, hasInput);
  return { start, etaMinutes, etaClock, marginMin, remainH, expectedPick, status };
}

function computePickRow(row, now, nextExsd) {
  const exsdBacklog = row.multi + row.singu;
  const rate = row.currHC * row.htp; // unit/h
  const hasInput = row.multi_has || row.singu_has;

  // ① 현재 시각 기준 — 지금부터 바로 집품 시작 가정 (기존 동작)
  const cur = pickEtaFrom(now, rate, exsdBacklog, nextExsd, hasInput);

  // ② 단일(싱귤레이션) 설정 시각 기준 — Multi+Singulation 전체를 단일 시각 이후 처리
  let singu = null;
  const singuDate = window.getPickSinguDate ? window.getPickSinguDate(now) : null;
  if (singuDate) {
    const passed = singuDate.getTime() <= now.getTime();
    // 단일 시각이 지났으면 이미 가동 중 → 현재 시각부터 산정
    const start = passed ? now : singuDate;
    // 단일 기준 마감 = 단일 시작 시각 이후 첫 Exsd.
    // (지났으면 현재 기준과 동일하므로 화면에 표시되는 nextExsd를 그대로 사용)
    const singuExsd = passed ? nextExsd : window.getNextExsd(start).date;
    singu = pickEtaFrom(start, rate, exsdBacklog, singuExsd, hasInput);
    singu.label = window.hhmm(singuDate);
    singu.exsdLabel = window.hhmm(singuExsd);
    singu.passed = passed;
  }

  // 기존 필드 호환 유지(현재 기준) + cur/singu 세트 추가
  return {
    exsdBacklog, rate,
    remainH: cur.remainH, expectedPick: cur.expectedPick,
    etaMinutes: cur.etaMinutes, etaClock: cur.etaClock,
    marginMin: cur.marginMin, status: cur.status,
    cur, singu
  };
}

// realCalc: 시뮬레이션 중 바뀐 행이면 실제 값 기준 계산 결과
function updatePickRowUI(tr, row, calc, realCalc) {
  const eb = tr.querySelector('[data-cell="exsdBacklog"]');
  const ep = tr.querySelector('[data-cell="expected"]');
  const eta = tr.querySelector('[data-cell="eta"]');

  const hasBacklogInput = row.multi_has || row.singu_has;
  if (hasBacklogInput) {
    eb.textContent = calc.exsdBacklog.toLocaleString();
    eb.classList.remove("muted");
  } else {
    eb.textContent = "—";
    eb.classList.add("muted");
  }

  // ---- 예상 집품량 (현재 기준 + 단일 기준) ----
  if (row.currHC > 0 && row.htp > 0) {
    let html =
      `<span class="dual-line"><b>${calc.rate.toLocaleString()} Unit/h</b>` +
      `<span class="sub">현재 ${formatHoursMinPick(calc.cur.remainH)} → <b>${calc.cur.expectedPick.toLocaleString()}</b> Unit</span>`;
    if (calc.singu && !calc.singu.passed) {
      html +=
        `<span class="sub singu">단일 ${calc.singu.label} ${formatHoursMinPick(calc.singu.remainH)} → <b>${calc.singu.expectedPick.toLocaleString()}</b> Unit</span>`;
    }
    html += `</span>`;
    ep.innerHTML = html;
    ep.classList.remove("muted");
  } else {
    ep.textContent = "—";
    ep.classList.add("muted");
  }

  // ---- 예상 완료 시간 ----
  if (calc.singu) {
    // 현재 기준 + 단일 기준 2줄
    eta.className = "eta-cell computed eta-multi";
    let lines = etaLineHTML("현재", calc.cur);
    if (calc.singu.passed) {
      lines += `<span class="eta-line muted small">단일 ${calc.singu.label} 지남 · 현재 기준 적용</span>`;
    } else {
      lines += etaLineHTML(`단일 ${calc.singu.label}`, calc.singu, calc.singu.exsdLabel);
    }
    eta.innerHTML = lines;
  } else {
    // 단일 미설정 — 기존 단일 줄 동작 유지
    eta.className = "eta-cell computed";
    if (calc.cur.etaClock) {
      const cls = calc.cur.status === "danger" ? "danger" : calc.cur.status === "warn" ? "warn" : "safe";
      eta.classList.add(cls);
      const sign = calc.cur.marginMin >= 0 ? `Exsd −${calc.cur.marginMin}분` : `Exsd +${Math.abs(calc.cur.marginMin)}분 지연`;
      eta.textContent = `${window.hhmm(calc.cur.etaClock)} (${sign})`;
    } else {
      eta.classList.add("muted");
      eta.textContent = "—";
    }
  }
  if (realCalc) eta.insertAdjacentHTML("beforeend", pickSimWasHTML(realCalc));
}

// 완료시간 한 줄 HTML — 라벨(현재/단일 HH:MM) + 예상 완료 시각 + 마감 여유
// exsdLabel 지정 시 여유 표기의 기준 마감을 "Exsd" 대신 해당 시각(예: 03:35)으로 보여준다.
function etaLineHTML(label, c, exsdLabel) {
  if (!c.etaClock) {
    return `<span class="eta-line muted">${label} —</span>`;
  }
  const cls = c.status === "danger" ? "danger" : c.status === "warn" ? "warn" : "safe";
  const base = exsdLabel || "Exsd";
  const sign = c.marginMin >= 0 ? `${base} −${c.marginMin}분` : `${base} +${Math.abs(c.marginMin)}분 지연`;
  return `<span class="eta-line ${cls}"><span class="eta-tag">${label}</span> <b>${window.hhmm(c.etaClock)}</b> <span class="eta-margin">(${sign})</span></span>`;
}

window.recomputePick = function () {
  const now = new Date();
  const { date: nextExsd } = window.getActiveExsd(now);

  const simOn = !!(window.Sim && window.Sim.isOn());
  const rows = [];
  const realRows = [];
  document.querySelectorAll("#pickTbody tr[data-floor]").forEach(tr => {
    const row = readPickRow(tr, true);
    const calc = computePickRow(row, now, nextExsd);
    let realCalc = null;
    if (simOn) {
      // 시뮬레이션 중에는 실제 값 기준도 함께 계산 (비교 패널 · '실제 …' 줄)
      const realRow = readPickRow(tr, false);
      realCalc = computePickRow(realRow, now, nextExsd);
      realRows.push({ tr, row: realRow, calc: realCalc });
    }
    const changed = simOn && row.currHC !== row.currHCReal;
    updatePickRowUI(tr, row, calc, changed ? realCalc : null);
    if (simOn) window.Sim.paintRow(tr, row.currHCReal, row.currHC);
    rows.push({ tr, row, calc });
  });
  window.__pickRowsReal = simOn ? realRows : rows;

  renderPickRecommend(rows, now, nextExsd);

  // 종합 현황 요약 바에서 참조할 수 있도록 노출
  window.__pickRows = rows;
  window.__pickNextExsd = nextExsd;
  if (window.refreshSummary) window.refreshSummary();
};

// ============== PICK 층간 충원 추천 ==============
function renderPickRecommend(rows, now, nextExsd) {
  const list = document.getElementById("pickRecommendList");

  const anyEntered = rows.some(({ row }) => PICK_FIELDS.some(f => row[f + "_has"]));
  if (!anyEntered) {
    list.innerHTML = `<span class="muted">값을 입력하면 자동으로 추천이 표시됩니다.</span>`;
    return;
  }

  const SAFE = window.THRESHOLDS.PICK_SAFE_MIN; // 40
  // 운영 중인 층 — 시뮬레이션으로 인원을 모두 뺀 층도 실제 인원이 있으면 포함 (시뮬 밖에서는 기존과 동일)
  const usable = rows.filter(({ row }) => row.htp > 0 && (row.currHC > 0 || row.currHCReal > 0));

  // 부족 층 = margin < SAFE (35분 미만 위험 + 35~40 주의 모두 포함하여 SAFE 확보 시도)
  // 인원 0명이 된 층(rate 0)은 완료 불가이므로 부족 층으로 본다
  const shorts = usable.filter(({ row, calc }) =>
    (calc.rate > 0 || row.currHC === 0) && calc.marginMin < SAFE && calc.exsdBacklog > 0);
  // 여유 층 = margin >= SAFE + 10 (50분 이상)
  const slacks = usable.filter(({ calc }) => calc.marginMin >= SAFE + 10 && calc.exsdBacklog >= 0);

  if (shorts.length === 0) {
    list.innerHTML = `<div class="rec-note ok">전 층 마감 ${SAFE}분 전 완료 여유 확보 — 별도 충원 추천 없음.</div>`;
    return;
  }

  // 각 부족 층마다 필요 추가 HC 계산: marginMin이 SAFE 이상 되도록
  // eta'(extra) = backlog / ((HC+extra)*htp) * 60
  // marginMin' = diffMin(nextExsd, now + eta') >= SAFE
  // → eta' <= remainMin - SAFE
  // → (HC+extra) >= backlog / ((remainMin - SAFE)/60 * htp)
  const moves = [];
  // copy slack capacity (per floor) — currHC의 절반까지 양보, 단 양보 후 자신도 SAFE 유지
  const slackCap = slacks.map(s => {
    const remainMinNow = window.diffMin(nextExsd, now);
    const cap = Math.min(
      Math.floor(s.row.currHC / 2),
      // 자기 자신이 SAFE 유지 가능한 최대 양보치 (양보 후 margin ≥ SAFE)
      maxGiveKeepingSafe(s.row, s.calc, remainMinNow, SAFE)
    );
    return { ...s, freeHC: Math.max(0, cap) };
  }).filter(s => s.freeHC > 0)
    .sort((a, b) => b.freeHC - a.freeHC);

  shorts.sort((a, b) => a.calc.marginMin - b.calc.marginMin); // 가장 위험한 층부터

  const remainMinNow = window.diffMin(nextExsd, now);
  for (const sh of shorts) {
    const plan = pickBoostPlan(sh.calc.exsdBacklog, sh.row.htp, sh.row.currHC, remainMinNow);
    if (plan.note) {
      moves.push({ to: sh.row.floor, note: plan.note });
      continue;
    }

    let remaining = plan.extra;
    for (const sl of slackCap) {
      if (remaining <= 0) break;
      if (sl.freeHC <= 0) continue;
      const move = Math.min(remaining, sl.freeHC);
      moves.push({ from: sl.row.floor, to: sh.row.floor, hc: move, basis: plan.basis });
      sl.freeHC -= move;
      remaining -= move;
    }
    if (remaining > 0) {
      moves.push({ from: "외부", to: sh.row.floor, hc: remaining, external: true, basis: plan.basis });
    }
  }

  if (moves.length === 0) {
    list.innerHTML = `<div class="rec-note warn">여유 층 없음. 부족 층의 외부 추가 인원 필요.</div>`;
    return;
  }

  list.innerHTML = moves.map(m => m.note
    ? window.moveNoteHTML(m.to, m.note)
    : window.moveRowHTML(m.from, m.to, m.hc, m.external, m.basis, "pick")
  ).join("");
}

// 부족 층 1곳의 추가 필요 HC 산정
// 목표는 기존과 같이 '마감 40분 전 완료'(SAFE) 우선, 현실적으로 어려우면 'Exsd 내 완료'.
//  - 목표 시각까지 일할 시간이 PICK_MIN_WORK_MIN(15분) 미만이면 그 목표는 쓰지 않는다.
//    (짧은 시간으로 나누면 필요 인원이 수백~수천 명으로 폭증하던 문제)
//  - SAFE 목표의 추가 인원이 max(현 인원, PICK_MIN_BOOST_HC)를 넘으면 Exsd 목표로 낮춘다.
// 반환: { extra, basis } — 추가 HC와 산정 기준 / { note } — 숫자 없이 안내
function pickBoostPlan(backlog, htp, currHC, remainMin) {
  const T = window.THRESHOLDS;
  const SAFE = T.PICK_SAFE_MIN;
  const MIN_WORK = T.PICK_MIN_WORK_MIN;
  const allowExtra = Math.max(currHC, T.PICK_MIN_BOOST_HC);
  const extraFor = (workMin) => Math.ceil(backlog / ((workMin / 60) * htp)) - currHC;

  const safeWork = remainMin - SAFE;
  const safeExtra = safeWork >= MIN_WORK ? extraFor(safeWork) : null;
  if (safeExtra !== null && safeExtra <= allowExtra) {
    return { extra: Math.max(1, safeExtra), basis: `${SAFE}분 전 완료 기준` };   // 최소 1명 (보수적, 기존 규칙)
  }

  if (remainMin < MIN_WORK) {
    return { note: `마감 ${MIN_WORK}분 미만 — 충원 효과 제한, 지연 대응 필요` };
  }

  const exsdExtra = extraFor(remainMin);
  if (exsdExtra <= 0) {
    return {
      note: `현 인원으로 Exsd 내 완료 예상 · ${SAFE}분 전 완료는 ` +
            (safeExtra !== null ? `+${safeExtra} HC 필요` : "시간 부족으로 어려움")
    };
  }
  return { extra: exsdExtra, basis: "Exsd 내 완료 기준" };
}

function formatHoursMinPick(hours) {
  if (!isFinite(hours) || hours < 0) return "—";
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

// 양보 후 자기 층 marginMin ≥ safeMin 유지하는 최대 양보 HC
function maxGiveKeepingSafe(row, calc, remainMinNow, safeMin) {
  if (calc.exsdBacklog <= 0) return Math.floor(row.currHC / 2);
  const availMin = remainMinNow - safeMin;
  if (availMin <= 0) return 0;
  const minHC = Math.ceil(calc.exsdBacklog / ((availMin / 60) * row.htp));
  return Math.max(0, row.currHC - minHC);
}
