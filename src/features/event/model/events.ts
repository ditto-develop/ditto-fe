/**
 * 홈에 띄우는 이벤트 팝업. 한 번에 하나만 띄운다 — 기간이 겹치는 이벤트를 넣으면 앞의 것이 이긴다.
 *
 * 기간은 KST 로 적고 `endsAt` 은 **포함하지 않는** 경계다(1.3(일)까지면 1.4 00:00). 기간이 지나면
 * 배포 없이 저절로 사라지므로, 끝난 이벤트는 다음 이벤트를 넣을 때 지운다.
 */
export interface HomeEvent {
  /** 저장소 키·분석 이벤트에 쓰는 id. 이벤트마다 달라야 "하루 동안 보지 않기"가 섞이지 않는다. */
  id: string;
  startsAt: string;
  endsAt: string;
  badge: string;
  title: string;
  description: string;
  details: readonly { label: string; value: string }[];
  ctaLabel: string;
  /** 참여 링크. 앱 밖(외부 브라우저)으로 연다. */
  url: string;
}

/** 2026 연말 이벤트 — 디자인: Figma "디토 이벤트 팝업 / Mobile", 설문은 기획이 운영하는 구글폼. */
export const HOME_EVENTS: readonly HomeEvent[] = [
  {
    id: "year_end_2026",
    startsAt: "2026-12-22T00:00:00+09:00",
    endsAt: "2027-01-04T00:00:00+09:00",
    badge: "2026 YEAR-END EVENT",
    title: "Ditto 연말 이벤트",
    description: "간단한 설문에 참여하시고 선물 받아가세요",
    details: [
      { label: "대상", value: "12월 디토 퀴즈 참여자" },
      { label: "기간", value: "12.22(화) – 1.3(일)" },
      { label: "혜택", value: "1만원 음료 기프티콘(추첨)" },
    ],
    ctaLabel: "이벤트 참여하기",
    url: "https://forms.gle/WZD3rFtmJB48oUQd8",
  },
];

/** `now` 에 진행 중인 이벤트. 없으면 null. */
export function findActiveEvent(now: number, events: readonly HomeEvent[] = HOME_EVENTS): HomeEvent | null {
  return (
    events.find((event) => Date.parse(event.startsAt) <= now && now < Date.parse(event.endsAt)) ?? null
  );
}
