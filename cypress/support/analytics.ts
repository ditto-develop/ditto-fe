/**
 * gtag 큐(`window.dataLayer`)에서 계측 이벤트를 읽는다.
 *
 * gtag.js 는 `arguments` 객체만 명령으로 처리하고 진짜 배열은 무시한다. 그래서 **배열로 들어간
 * 이벤트는 여기서 실패시킨다** — 예전 스펙은 반대로 배열만 골라 읽어, 운영에서 한 건도 전송되지
 * 않는 상태를 통과로 봤다. GTM 이 넣는 일반 객체(`{ event: "gtm.js" }`)는 건너뛴다.
 */

function trackedEvents(win: Window): Cypress.TrackedEvent[] {
  const dataLayer = (win as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
  return dataLayer
    .filter((entry) => entry[0] === "event")
    .map((entry) => {
      if (Object.prototype.toString.call(entry) !== "[object Arguments]") {
        throw new Error(`${String(entry[1])} 이벤트가 arguments 가 아닌 형식으로 들어갔다 — gtag.js 가 무시한다`);
      }
      return { name: String(entry[1]), params: (entry[2] ?? {}) as Record<string, unknown> };
    });
}

// 명령이 아니라 쿼리다 — `should` 로 이으면 이벤트가 쌓일 때까지 큐를 다시 읽는다.
Cypress.Commands.addQuery("trackedEvents", function trackedEventsQuery() {
  const getWindow = cy.now("window") as () => Window;
  return () => trackedEvents(getWindow());
});
