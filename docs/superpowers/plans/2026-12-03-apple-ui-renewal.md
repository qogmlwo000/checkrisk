# Apple 스타일 UI 리뉴얼 Implementation Plan

> 실행: superpowers:executing-plans (인라인). 체크박스로 진행 추적.

**Goal:** 기능을 그대로 둔 채 Check Risk 화면을 툴바 + 인스펙터 레이아웃의 Apple 스타일로 재구성한다.

**Architecture:** 정적 단일 페이지(index.html + styles.css + js/*.js, 빌드 없음). HTML 구조와 CSS를 교체하고,
JS는 DOM 계약(spec의 "유지해야 할 DOM 계약")을 지키면서 표시 문자열·클래스·소규모 UI 바인딩만 수정한다.

**Tech Stack:** 바닐라 HTML/CSS/JS, Pretendard, html2canvas 1.4.1, Firebase 10 (변경 없음)

## Global Constraints
- 계산 로직(compute*, recommend 알고리즘, firebase.js)은 수정 금지
- spec의 DOM 계약 id/class/data 속성 유지
- 캡처 영역 CSS에 `color-mix()`/`oklch()`/`background-clip:text` 금지
- 테스트 중 공유 Firestore 쓰기 차단: 페이지 로드 직후 `window.onLocalChange = () => {}`

---

### Task 1: HTML 구조 재구성 + 아이콘 스프라이트
**Files:** Modify `index.html`
- `<head>`: 테마 선적용 인라인 스크립트(localStorage → 없으면 prefers-color-scheme), `data-theme` 하드코딩 제거
- `<svg hidden>` 스프라이트: i-bell i-bell-off i-moon i-sun i-export i-camera i-copy i-trash i-chevron i-clock i-x i-arrow-right i-sparkles i-warning i-check i-cloud i-restore i-flash i-speaker i-message i-info i-list
- `header.toolbar` > brand(아이콘+시계/날짜) · `.tab-bar`(세그먼트) · `#miniCountdown` · actions(syncDot, exportBtn, snapshotBtn, alertBtn+alertPop, themeToggle)
- `#ticker.notice` > `.notice-msg` span 3개
- `.layout` > `main.content`(#packCard, #pickCard) + `aside.inspector`(#countdownCard, #summaryBar, `[data-tab-scope="packCard"]` 안에 #packRecommend·#aiGuide)
- #packCard 헤더에 `상세 분석` 스위치(#descToggle)
- 스냅샷 모달/토스트/플래시 유지
**Verify:** 페이지 로드 시 콘솔 에러 없음, 모든 계약 id 존재(`document.getElementById` 루프)

### Task 2: CSS 디자인 시스템 전면 교체
**Files:** Replace `styles.css`
- 토큰(light/dark) → 베이스 → toolbar/segmented/notice → layout/inspector → countdown widget → summary → card/group/table/input → pills/eta → PICK singu → recommend/AI → toast HUD → popover/switch → modal/capture modal → urgent/flash → responsive → reduced-motion
**Verify:** 1440·1024 폭, 라이트/다크 스크린샷

### Task 3: JS 표시부 수정
**Files:** Modify `js/main.js`, `js/pack.js`, `js/pick.js`, `js/alerts.js`, `js/exportsnap.js`, `js/capture.js`
- main.js: urgent 클래스 → `body.is-urgent/.is-critical`, `#miniCountdown` 갱신, 칩 클릭 선택, 테마(system follow + 토글 고정 + SVG 아이콘), notice 순환, `상세 분석` 스위치, bindTabs가 `[data-tab-scope]`도 토글
- pack.js: 접기 버튼 chevron+aria-expanded, 초기화/캡처 버튼 아이콘, 설명행 `tr.pack-desc-row`, 위험/안전 pill, AI 가이드 이모지 → 순번 배지, 추천 `.move` 행 구조
- pick.js: 추천 `.move` 행 구조
- alerts.js: 벨 아이콘 SVG 교체(on/off)
- exportsnap.js: 스냅샷 버튼 아이콘
- capture.js: `buildCaptureHeader()`로 헤더 생성, showToast 이모지 제거 + 아이콘
**Verify:** 값 입력 시 셀/요약/추천/AI 가이드 갱신, 캡처 폴백 모달 이미지 확인

### Task 4: 브라우저 검증
- 계약 id 체크, 입력→계산, 접기/상세 스위치/초기화(confirm), Exsd 셀렉트·칩, 단일 설정 시각(↑↓), 스냅샷 저장/복원/삭제, 알림 팝오버, 테마 토글, 캡처(헤더 포함) 결과 이미지
- README의 테마/캡처 설명 갱신
