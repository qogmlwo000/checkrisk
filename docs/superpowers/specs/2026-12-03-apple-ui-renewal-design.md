# Check Risk — 애플 스타일 UI 리뉴얼 설계

날짜: 2026-12-03 · 상태: 사용자 승인

## 목표
기존 기능(계산·Firebase 실시간 동기화·캡처·스냅샷·CSV·긴급 알림·초기화·그룹 접기·단일 설정 시각·Exsd 선택)을 모두 유지한 채,
UI를 Apple(iOS/macOS) 스타일로 재구성해 가독성과 사용 편의성을 높인다.

## 결정 사항
- 범위: 레이아웃 재구성 포함 (A안: 툴바 + 오른쪽 인스펙터)
- 기본 테마: 시스템 설정(prefers-color-scheme) 따라감. 토글하면 localStorage(`checkrisk_theme`)에 고정
- PACK 행별 상세 분석 줄: `상세 분석` 스위치로 숨김/표시 (기본 표시, `checkrisk_pack_desc` 기억). 캡처에는 항상 포함

## 레이아웃
```
┌ toolbar (sticky, blur) ─────────────────────────────────────────────┐
│ 앱 아이콘 · 시계/날짜 │ [PACK | PICK] 세그먼트 │ 공유상태 · 내보내기 · 스냅샷 · 알림 · 테마 │
├ notice banner (고정, 문구 페이드 순환) ───────────────────────────────┤
│ main.content                          │ aside.inspector (sticky)     │
│  #packCard: 상세분석 스위치 + 그룹 표들 │  카운트다운 위젯(#countdownCard)│
│  #pickCard: 단일설정·초기화·캡처 + 표   │  종합 현황(#summaryBar)        │
│            + PICK 충원 추천(캡처 포함) │  PACK 충원 추천 + AI 가이드     │
│                                       │   (PACK 탭일 때만 표시)         │
└───────────────────────────────────────┴──────────────────────────────┘
```
- 1180px 미만: 단일 컬럼, 인스펙터가 본문 위로. 툴바에 미니 카운트다운(`#miniCountdown`) 표시
- PACK 충원 추천/AI 가이드는 어떤 캡처 대상에도 속하지 않으므로 인스펙터로 이동해도 캡처 결과에 영향 없음
- PICK 충원 추천은 `#pickCard` 캡처에 포함되어 왔으므로 카드 안에 유지

## 시각 언어
- 색: Apple 시스템 컬러. Light `#F2F2F7` 배경/`#FFF` 카드, Dark `#000` 배경/`#1C1C1E` 카드/`#2C2C2E` 2단계
  - 신호색 채움: blue `#007AFF`/`#0A84FF`, red `#FF3B30`/`#FF453A`, orange `#FF9500`/`#FF9F0A`, green `#34C759`/`#30D158`
  - 라이트 글자용 고대비: red `#D70015`, orange `#C93400`, green `#248A3D`, blue `#0040DD`
- 글꼴: Pretendard 유지, 본문 13~15px, 숫자 tabular-nums, 굵기 400–700
- 형태: 카드 라운드 16–20px, 컨트롤 8–10px, 헤어라인 구분선, 부드러운 그림자. 글로우/그리드/네온 제거
- 아이콘: 인라인 SVG 스프라이트(SF Symbols 느낌 라인 아이콘). 이모지 제거
- 상태: 색 배지(pill) — 위험/주의/안전
- 입력: 36px, 채움 배경, 파란 포커스 링. 스위치는 iOS 스타일(켜짐 = green)

## 동작 변경/추가
- 흐르는 티커 → 고정 배너 + 문구 페이드 순환(동일 문구)
- Exsd 일정 칩 클릭 → 해당 Exsd 수동 선택(셀렉트와 동일 동작). 활성 칩 재클릭 → 자동
- 긴급 펄스: `#topbar.urgent/.critical` → `body.is-urgent/.is-critical`; 카운트다운 위젯이 빨강 펄스(1h 이하 1.2s, 10분 이하 0.6s)
- 토스트: 앞머리 이모지 제거 후 종류별 아이콘(HUD 스타일)
- 캡처 헤더: `#topbar` 복제 대신 `buildCaptureHeader()`가 시계·날짜·기준 Exsd·남은 시간·일정 칩을 정적 DOM으로 생성

## 캡처 호환 제약 (html2canvas 1.4.1)
- 캡처되는 영역에 `color-mix()`, `oklch()`, `background-clip:text` 사용 금지 — rgba/hex만
- `backdrop-filter`는 무시되므로 캡처 영역 배경은 불투명 색으로
- 제거 대상 클래스 유지: `.capture-btn .card-hint .reset-btn .group-collapse-btn .singu-clear`

## 유지해야 할 DOM 계약 (JS 의존)
id: nowClock nowDate exsdSelect nextExsd countdown exsdChips syncDot alertBtn alertPop alOptFlash alOptSound alOptNotify
themeToggle summaryBar sumStatus sumStatusText sumStatusSub tilePack(Val/Sub) tilePick(Val/Sub) tileShortage(Val/Sub)
tileHC(Val/Sub) tileUrgent(Val/Sub) exportBtn snapshotBtn packCard pickCard packGroups packRecommendList aiGuideBody
pickSinguClock pickSinguH pickSinguM pickSinguClear pickSinguTime pickTable pickTbody pickRecommendList toast alertFlash
snapModal snapClose snapName snapSaveBtn snapList ticker
class/data: .tab-btn[data-tab] · main > .card · .capture-btn[data-target][data-include-header] · .reset-btn[data-reset-group|data-reset-target]
· tr[data-pp] / tr[data-floor] · [data-field] · [data-cell]

## 검증
- 라이트/다크 × 1440/1024 폭 스크린샷
- 값 입력 → 계산·요약·추천·AI 가이드 갱신, 그룹 접기, 상세 분석 스위치, 초기화, 캡처(폴백 모달 이미지 확인), 스냅샷 저장/복원/삭제, 알림 팝오버, Exsd 선택/칩 클릭, 단일 설정 시각
- 테스트 중 `window.onLocalChange`를 no-op으로 바꿔 공유 Firestore 쓰기 차단
