# 가상 배치 시뮬레이션 Implementation Plan

> 실행: superpowers:executing-plans (인라인). 설계: docs/superpowers/specs/2026-12-03-sim-placement-design.md

**Goal:** 공유 값을 건드리지 않는 현 인원 시뮬레이션 모드 추가.
**Architecture:** 차이(delta) 오버레이. `js/sim.js`가 상태·UI·이벤트를 담당하고, pack/pick은 행 읽기 시 delta만 더한다.

## Global Constraints
- compute* 계산 함수, firebase.js 수정 금지
- 시뮬 상태는 Firestore/localStorage에 쓰지 않음 (메모리만)

### Task 1: 계산 경로에 delta 반영
- pack.js/pick.js: `readXRow(tr, useSim=true)`, `currHCReal` 보존, 현 인원 td에 `hc-cell`, 컬럼 폭 조정
- recompute*: 시뮬 중 실제 행 병행 계산(`__packRowsReal/__pickRowsReal`), ETA 칸에 `실제 …` 줄, `Sim.paintRow` 호출
- summary.js: `computeSummary(packRows, pickRows)` 분리, 끝에서 `Sim.renderPanel()`
- 검증: 시뮬 끈 상태에서 기존 수치 불변

### Task 2: sim.js + 화면
- 상태/delta API, enter/exit/clear/apply/withSuspended, paintRow, renderPanel, 이벤트 위임
- index.html: 아이콘 `i-sliders`, 툴바 버튼, `#simCard`, 스크립트 로드
- styles.css: 보라 토큰, 스테퍼, 배지, 카드, 잠금 상태, 반응형 area

### Task 3: 연동·방어
- moveRowHTML에 data-sim-* 속성 (PACK/PICK 추천)
- main.js bindInputs: `data-field` 없는 대상 무시
- exportsnap.js: CSV는 실제 값 기준
- capture.js: 시뮬 배지, `.sim-btn` 제거

### Task 4: 브라우저 검증 (spec의 검증 목록)
