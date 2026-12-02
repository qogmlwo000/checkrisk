// ============== 아이콘 헬퍼 ==============
// index.html 상단 SVG 스프라이트(<symbol id="i-...">)를 참조하는 인라인 아이콘 마크업을 만든다.
window.icon = function (id, cls) {
  return `<svg class="ico${cls ? " " + cls : ""}" aria-hidden="true" focusable="false"><use href="#${id}"></use></svg>`;
};
