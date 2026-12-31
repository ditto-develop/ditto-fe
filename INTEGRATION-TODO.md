# FE 남은 작업 (TODO)

> 갱신: 2026-08-26
>
> BE 개발 요청서는 발송 완료됐고 정본은 리포지토리 위키에 있다 —
> [BE-Request](https://github.com/ditto-develop/ditto-fe/wiki/BE-Request).
> **2026-08-26 BE 회신**: 그룹 투표 · 채팅방 나가기 · 어드민 시각 조정 수정이 배포됐고,
> 나머지 요청도 A-3(타인 프로필 보조, P2 — 재현님 담당)만 남기고 전부 반영됐다.
> **2026-09-03**: A-3도 배포돼 FE 연동까지 끝났다(위키 `Frontend-Native-Login-Peer-Profile-Guide`).
> **§A-2 · A-3 · A-4 · A-5 · A-6은 FE 연동까지 끝났다.** 남은 §A 항목은 A-7 · A-8뿐이다.
>
> ⚠️ 라이브 스펙(`https://api.ditto.pics/docs/openapi.yaml`)이 요청서와 **필드명이 다른 곳이
> 있다**(§A-5). 연동 전에는 요청서가 아니라 라이브 스펙을 정본으로 대조할 것.
>
> §A-2 · §A-5 번호는 코드 주석이 참조하므로 그대로 둔다. §A-3 주석은 연동과 함께 지웠다.

| 출처 | URL |
|---|---|
| 라이브 Swagger | `https://api.ditto.pics/docs` → 실제 로드는 `/docs/openapi.yaml` (정본) |
| BE 위키 | `github.com/ditto-develop/ditto-server/wiki` |

---

## 0. 배포 · 인프라

### 0-0. 🔴 프로덕션 DNS 장애 — `ditto.pics` 아펙스에 레코드가 없다

**2026-08-26 발견. 실사용자가 프로덕션에 접속할 수 없는 상태다.**

공개 리졸버(8.8.8.8 / 1.1.1.1) 양쪽에서 아펙스 `ditto.pics`의 A·AAAA·CNAME·MX·TXT가
**전부 비어 있다**(존은 존재, `status: NOERROR`).

```
dig +short @8.8.8.8 ditto.pics A      → (빈 응답)
dig +short @8.8.8.8 www.ditto.pics    → d28wm0h79feewt.cloudfront.net ✅
dig +short @8.8.8.8 test.ditto.pics   → d28wm0h79feewt.cloudfront.net ✅
```

그런데 `www.ditto.pics`는 CloudFront에서 **301로 `https://ditto.pics/`로 보낸다.**
→ www로 들어와도 존재하지 않는 도메인으로 튕긴다. staging(`test.ditto.pics`)만 살아 있다.

- 네임서버가 Route53이 아니라 `ns1~4.hosting.co.kr` 이다. DNS는 해당 호스팅 콘솔에서 관리된다.
- 아펙스는 CNAME을 쓸 수 없으므로 호스팅 업체의 **ALIAS/ANAME** 기능이 필요하다.
  없으면 Route53으로 이전하거나, www를 정본으로 바꾸고 301 방향을 뒤집어야 한다.

---

### 0-1. 정적 export의 동적 라우트가 하드 로드에서 깨진다

`output: 'export'`는 동적 라우트를 `generateStaticParams`의 더미값(`placeholder`) 한 장으로만
내보낸다. 실제 id 경로는 S3에 객체가 없고, CloudFront가 404를 **루트 `index.html`(HTTP 200)** 으로
덮고 있어 주소창만 `/profile/12/`인 채 앱 첫 화면(로그인)이 뜬다.
확인: `curl -o /dev/null -w "%{http_code}" https://test.ditto.pics/존재하지않는경로/` → `200`.

앱 안에서 이동할 때만 동작하는 이유는 부모 세그먼트(`/profile`, `/chat`)가 실제 정적 라우트로
존재해 Next 클라이언트 라우터가 이어받기 때문이다. 신고 화면은 부모(`/report`)가 없어
하드 내비게이션으로 떨어졌고, 그래서 `/report?userId=..` 정적 라우트로 이미 옮겼다.

- **정정(2026-12-31)**: 앱 안 이동도 `/chat/one-on-one/{id}/index.txt`가 404라 페이지를 새로 받고
  있었다. CloudFront 함수가 `.txt`도 placeholder 폴더로 rewrite 한다(ditto-fe#88).

**남은 라우트 4계열** — `/profile/[id]`, `/quiz/[id]`,
`/chat/one-on-one/[roomId]`(+`/rate`), `/chat/group/[roomId]`(+`/rate`).

권장안은 CloudFront viewer-request Function으로 **placeholder 페이지에 rewrite** 하는 것이다.
`useStaticRouteParam`(`src/shared/lib/staticRouteParam.ts`)이 이미 이 방식을 전제로
주소에서 진짜 id를 읽도록 작성돼 있어 FE 변경이 사실상 없고,
공유·딥링크 URL이 유지된다(알림 딥링크가 방 URL을 그대로 쓴다).

```
1단계 (본체) — viewer-request rewrite
  /profile/{id}/                → /profile/placeholder/index.html
  /quiz/{id}/                   → /quiz/placeholder/index.html
  /chat/one-on-one/{id}/        → /chat/one-on-one/placeholder/index.html
  /chat/one-on-one/{id}/rate/   → /chat/one-on-one/placeholder/rate/index.html
  /chat/group/{id}/ · .../rate/ → 동일
2단계 — 그 다음에야 404 폴백을 /index.html(200) → /404.html(404)로 교체
```

순서가 중요하다. **2단계만 하면 더 나빠진다** — 지금 첫 화면이 뜨던 자리에 404가 뜰 뿐이다.

- ⚠️ **드리프트**: 패턴 목록이 AWS에만 살면 새 동적 라우트가 조용히 깨진다.
  `out/**/placeholder`를 스캔해 함수 소스를 생성하고 배포 워크플로에서 publish 하면 없앨 수 있다.
- ✅ **드리프트 해소됨(2026-08-26)**: `out/**/placeholder`를 스캔해 함수 소스를 생성하는
  `scripts/generate-cf-rewrite-function.mjs`를 추가했다. 배포 워크플로가 `--check`로
  빌드 산출물과 커밋본 불일치 시 배포를 중단한다.
- 🔴 **정정(2026-08-26)**: 위의 "미검증 / 한 번도 동작한 적이 없다"는 **사실이 아니었다.**
  staging 실측 결과 rewrite는 **이미 동작 중이고 과매칭 상태**다. 동적 세그먼트를
  무제한 매칭해서 **형제 정적 라우트 3개를 placeholder로 덮고 있다**:
  `/profile/edit/`(9521 서빙 / 실제 16759), `/profile/intro-note/`(9521 / 16555),
  `/quiz/current/`(9489 / 9895). 하드 로드에서만 재현되어(앱 내부 이동은 Next 라우터가
  받는다) 그동안 드러나지 않았다.
  → `infra/cloudfront/rewrite-dynamic-routes.js`는 **숫자 id만 매칭**해 이를 막는다.
  연결은 신규 도입이 아니라 **기존 과매칭의 수정**이다.
- ⚠️ **연결 전 필수 확인**: CloudFront는 behavior당 viewer-request 함수를 하나만 붙일 수
  있다. 지금 무엇이 rewrite를 하고 있는지 콘솔에서 확인하지 않고 붙이면 기존 함수가
  교체되어 사이트 전체가 깨질 수 있다. 기존 함수가 host 기반 staging/prod 프리픽스 분기를
  겸하고 있다면 그 로직을 합쳐야 한다.
- ⚠️ **staging 단독 검증 불가**: `ditto.pics`와 `test.ditto.pics`가 같은 배포판
  (E2IAN5BWR5D33B)을 쓴다. default behavior에 붙이면 prod에 즉시 적용된다.
- 배포 IAM 롤에 `cloudfront:UpdateFunction` · `PublishFunction` ·
  (최초 연결 시) `UpdateDistribution` 권한이 추가로 필요하다.

---

## A. BE 구현 대기 — 계약은 확정됨 (2026-08-24 회신)

### A-2. 그룹 투표 — ✅ 연동 완료 (2026-08-26)

BE 배포 완료(위키 `Frontend-Vote-Guide`). FE 이관도 끝났다.

- API: `src/features/chat/api/voteApi.ts` — 목록·상세·생성·cast·close 5개. 다섯 응답이 모두
  같은 상세 형태라 성공 후 재조회가 없다.
- 상태: `useGroupVote`. **진실은 목록 REST이고 STOMP는 갱신 신호일 뿐이다** —
  `VOTE_CREATED:{id}` / `VOTE_CLOSED:{id}` SYSTEM 메시지를 보면 목록을 다시 읽는다
  (`parseVoteSystemMessage`). 인메모리 브로커라 전달 보장이 없어 이 구조가 필수다.
- 집계: `lib/voteResult.ts`. **서버는 승자·득표율을 계산하지 않는다** — `voterIds.length`로
  FE가 1위·동표를 판정하고, 선택지 배열 순서(=입력 순)를 그대로 노출한다.
- 화면: 배너 → 제출/결과, 생성 모달, VOTE_CREATED 카드까지 `GroupChatRoomPageClient`에 연결됨.
  결과 화면에 **투표 마감** 진입점을 새로 넣었다(방 멤버 누구나·멱등).
- 장소 검색은 **BE 프록시가 아니라 카카오 지도 SDK 직접 호출**이다(`lib/placeSearch.ts`).
  `loadKakaoMaps()`가 이미 `libraries=services`로 불러온다.
- **선택지 추가·삭제 UI는 제거했다** — API를 만들지 않기로 확정됐다. 선택지는 생성 시 확정.
- 목업: `src/mocks/voteStore.ts` + 핸들러 5개(인메모리 상태를 실제로 갱신).
- E2E: `cypress/e2e/chat/group-vote.cy.ts`.

⚠️ **투표 생성 플로우는 E2E로 고정하지 못했다** — 장소 선택이 카카오 지도 SDK의 키워드 검색에
의존해 테스트 환경에서 결정적이지 않다. 생성 진입점의 노출/숨김 규칙만 검증한다.
실기기·스테이징에서 눈으로 확인할 것.

### A-3. 타인 프로필 보조 — ✅ 연동 완료 (2026-09-03)

BE 배포 완료. 정본은 위키
[`Frontend-Native-Login-Peer-Profile-Guide`](https://github.com/ditto-develop/ditto-server/wiki/Frontend-Native-Login-Peer-Profile-Guide)
2번이고, 라이브 스펙에도 두 엔드포인트가 다 올라와 있다.

**2026-08-26 회신과 달라진 점이 둘 있다 — 그쪽이 아니라 아래가 정본이다.**

- **평가 코멘트는 공개된다.** "평균+총건수만"이 아니라 `GET /users/me/ratings`와 **완전히 같은
  스키마**(`noShowCount`·`ratings[].comment` 포함)로 내려온다. 그래서 타입도 하나를 공유한다
  (`RatingSummary` — 이름에서 `My`를 뗐다).
- **퀴즈 답변은 일치 "요약"이다.** 상대의 선택지 원문은 없고
  `quizSetId / matchedCount / totalCount / matchRate`뿐이다. 화면이 쓰는 건 일치 개수와 등급
  라벨뿐이라 요청서의 "일치 개수만 줘도 된다" 쪽으로 확정됐다.

| 연동 | 위치 |
|---|---|
| `GET /users/{id}/ratings` | `getUserRatingSummary()` — `features/profile/api/profileApi.ts` |
| `GET /users/{id}/answers` | `getUserAnswerMatch()` — 같은 파일. `quizSetId`를 문자열로 정규화 |
| 받은 평가 카드 | `ProfileDetailModal` · `IntroNoteContainer` → `ProfileIntroView` |
| 답변 일치 배지 | `GroupMemberListPage` (그룹 채팅 멤버 전체보기) |

- **공개 여부 플래그는 없다.** 서버가 `isPublic`을 주지 않으므로 화면은
  `totalCount >= publicThreshold`로만 판정한다. 내 프로필(`ReceivedRatingsCard`)과 같은 기준이라
  두 화면이 어긋나지 않는다. 미달이면 서버가 평균·노쇼를 0, `ratings`를 빈 배열로 내린다.
  → `ProfileIntroView`가 들고 있던 `isPublic` 기반 로컬 타입을 지우고 공용 타입을 쓴다.
- **등급 라벨 문구는 FE가 정본이다.** 서버는 수치만 준다. `getMatchBadgeInfo`를 그대로 쓴다
  (서버가 문자열까지 내려주면 정본이 둘이 된다 — BE와 합의한 사항).
- **함께 완주한 퀴즈셋이 없으면 `quizSetId: null`, 나머지 0이다. 403이 아니다** → 배지를 숨긴다.
- 열람 권한은 공개 프로필과 동일하다. 매칭 성사 전에는 `/profile`이 403이라
  `useUserProfile`이 후보 목록으로 폴백하는데, 이때 `/ratings`도 같이 403이라 평가 섹션이
  자연히 숨는다(의도된 동작).
- `PublicProfileResponse.rating`이 이제 평균 별점으로 채워진다(공개 기준 미달이면 여전히 null).
  FE는 이미 `dto.rating`을 읽고 있어 **변경 없음**. 평균만 필요한 자리는 `/ratings`를 따로
  부르지 않는다.
- `preferredMinAge` · `preferredMaxAge`는 여전히 미사용(null)이다.
- 목업: `src/mocks/fixtures/user-ratings.json` · `user-answer-match.json` + 핸들러 2개
  (이전엔 `success([])`를 돌려주고 있었다). Cypress 픽스처도 같은 파일을 복제해 쓴다.
- E2E: `cypress/e2e/matching-profile/02-intro-note.cy.ts`(받은 평가 공개/비공개),
  `cypress/e2e/chat/group.cy.ts`(멤버 목록 배지 노출/숨김).

### A-4. 그룹 채팅 개별 이탈 + 인원 부족 종료 — ✅ 연동 완료 (2026-08-26)

`POST /api/v1/chat/rooms/{roomId}/leave` 배포 완료.

- `leaveChatRoom()` 추가. 방 유형별 분기 없음 — 1:1·재매칭에 불러도 서버가 end와 동일 처리.
- `GroupChatMenuBottomSheet`에 '대화방 나가기' + 그룹 문구를 쓴 `ChatLeaveModal` 재사용.
- `ChatRoomEndedReason`에 `INSUFFICIENT_MEMBERS`, `ChatRoom`에 `hasLeft` 추가.
  나간 방은 입력창·평가 버튼을 숨겨 읽기 전용으로 둔다.
- **`MEMBER_LEFT`는 방을 끝내지 않는다** — `isRoomEndedSystemMessage`에서 의도적으로 제외했고
  회귀 테스트로 못 박아 뒀다(`roomState.test.ts`). `USER_LEFT`와 정반대라 섞이면 그룹 방이
  한 명 나갈 때마다 종료 화면으로 넘어간다.
- `getSystemMessageText`에 세 번째 인자(나간 사람 닉네임)를 추가했다. 기존 호출부는 그대로 동작한다.

### A-5. 회원가입 누락 필드 — ✅ 연동 완료 (2026-08-26)

라이브 스펙을 다시 읽어 보니 **요청서의 필드명과 다르게 반영돼 있었다.**

- `profileImageUrl`은 **별도 필드가 아니다.** `caricature`에 실은 아바타 경로가 프로필 조회의
  `profileImageUrl`로 그대로 나간다(스펙 설명 명시). FE는 이미 보내고 있었다 — 할 일 없음.
- 소개는 `introduce`가 아니라 **`introduction`**(한 줄 소개, 최대 50자)이고,
  소개노트 Q10('나를 한 줄로 표현한다면?') 답변으로 저장된다.
  → `Tutorial.tsx`가 `formData.introduce[9]`를 `introduction`으로 보낸다.
- 나머지 소개노트 9개는 가입 직후 `PUT /users/me/intro-notes/{code}`로 저장한다.
  가입은 이미 끝난 상태라 저장 실패해도 되돌리지 않는다(`Promise.allSettled`).

### A-6. 탈퇴 사유 자유 입력 — ✅ 연동 완료 (2026-08-26)

`reasonDetail`(선택, 최대 100자)이 라이브에 있다. `leaveExternalUser(id, reason, reasonDetail)`로
넓히고 탈퇴 화면에 선택 입력 textarea를 추가했다. '기타'가 아니어도 보낸다(BE가 허용).

### A-7. 매칭 히스토리 — **Figma 대기**

화면도 API도 없다. 1:1/그룹/재매칭 3종 · 탭 구분. **디자인이 먼저 나와야 착수 가능.**

### A-8. 어드민 API

어드민 화면이 쓰는 엔드포인트는 라이브 스펙에 `/api/v1/admin/quiz-sets/{quizSetId}/matching/regenerate`
하나뿐이다. 나머지는 미문서화 상태로 동작 중이라 계약 확정이 필요하다.

### A-9. 로드맵 — 일정 회신 완료

| 항목 | 상태 |
|---|---|
| `GET /api/v1/rematches` | 계획 확정, 다음 착수 후보 |
| 채팅 연장 (#121) | 이번 분기 내 목표(확정 일정 아님) |
| 타이핑 표시 · 읽음 실시간 | 채팅 연장과 같은 묶음 |
| STOMP 전송 실패 응답 | 같은 묶음. 오면 에코 타임아웃(`SEND_ECHO_TIMEOUT_MS`)을 교체 |
| 성사·개방 푸시 알림 | **이번 분기 밖** — FCM 인프라 자체가 없다. 폴링 유지 |

### A-10. ✅ 애플 로그인 — **BE 배포됨, 플래그 켰다 (2026-09-08)**

App Store 가이드라인 4.8 때문에 **없으면 심사를 통과하지 못한다.** 계약 정본은 BE 위키
[[Frontend-Apple-Login-Guide]]이고, FE 는 그 계약대로 앱·웹 양쪽을 배선해 뒀다.
절차·주의점은 `docs/app-shell-runbook.md` §6.

켜기 전 조건 두 개가 2026-09-08 에 모두 충족돼 `NEXT_PUBLIC_APPLE_LOGIN_ENABLED` 를 켰다.

- 라이브 스펙에 `apple` 이 있다 — `/api/v1/users/social-login/apple/native` 와
  `/{provider}` 의 `APPLE` 이 모두 떴다.
- 웹 Services ID·Return URL 이 등록됐다 — `/social-login/APPLE` 이
  `client_id=pics.ditto.web` 로 302 하고 애플이 인가 화면을 돌려준다(미등록이면
  `invalid_client` 오류 페이지가 온다).

남은 것:

- ⬜ **실기기 스모크(네이티브 경로).** 앱은 원격 URL 로드라 프로덕션 플래그가 켜져야
  기기에서 버튼이 보인다 — "켜고 나서 확인"이 맞는 순서다. 웹 경로는 이미 동작한다.
- 요청 필드는 `identityToken` · `rawNonce` · `name` 셋이다. FE 가 먼저 가정했던 이름
  (`nonce`·`fullName`)과 달랐고, `authorizationCode` 는 **서버가 쓰지 않는다.**
- **탈퇴 시 애플 토큰 폐기(`/auth/revoke`)를 BE 가 여전히 하지 않는다** → A-11.
  플래그가 켜진 지금은 이게 **앱 심사 제출 전 미결 과제**로 남는다.

### A-11. 🔴 애플 탈퇴 시 토큰 폐기 — **BE 필요, FE 로는 불가능**

애플은 Sign in with Apple 을 제공하면서 계정 삭제도 제공하는 앱에
`POST https://appleid.apple.com/auth/revoke` 로 **토큰 폐기를 의무화**한다. 가이드라인
5.1.1(v)와 묶여 있어 안 하면 리젝 사유다. 탈퇴 화면(`/settings/withdraw`)은 이미 완성돼
있으므로, 애플 로그인을 켜는 순간 이 요구가 그대로 걸린다.

**FE 가 할 수 없는 일이다.** 폐기 요청에는 팀 비공개 키(`.p8`)로 ES256 서명한
client_secret JWT 가 필요하다. 이 앱은 원격 URL 로드라 웹 번들이 곧 공개 자산이므로,
그 키가 프런트에 있으면 **누구나 아무 사용자의 애플 토큰을 폐기할 수 있다.**

**BE 가 해야 하는 것**

1. 최초 로그인에서 `authorizationCode` 를 받아 `POST appleid.apple.com/auth/token` 으로
   교환하고 **refresh token 을 저장**한다. (지금은 인가 코드 교환을 하지 않는다 — 위키 §2)
2. 탈퇴 처리에서 그 refresh token 으로 `/auth/revoke` 를 호출한다.
3. client_secret 용 **Sign in with Apple 전용 `.p8`** 발급(푸시 APNs 키와 다른 키).
   수명 최대 6개월이라 갱신 경로가 필요하다.

**BE 가 1번을 받기로 하면 FE 변경은 한 줄이다.** 네이티브 플러그인이 `authorizationCode`
를 이미 돌려주고 있으므로 `loginWithExternalAppleNative` 의 body 에 한 필드를 더하면 된다.
지금은 **일부러 보내지 않는다** — 위키 계약에 없는 필드라 서버 역직렬화 설정에 따라
로그인 전체가 깨질 수 있고, 서버가 저장하지도 않아 이득이 없다.

⚠️ **앱스토어 제출 전에 결론이 나야 한다.** 폐기 없이 탈퇴가 돌면 심사에서 걸린다.
애플 로그인 플래그는 2026-09-08 에 켰다(A-10) — 웹은 심사 대상이 아니라 지금 문제가 되지
않지만, **앱 제출 시점에는 미결로 남길 수 없다.**

### A-12. ✅ CORS 허용 origin 에 프로덕션 도메인이 없다 — **해결됨 (2026-09-08 확인)**

> `https://ditto.pics` 가 허용 목록에 들어왔다. 프리플라이트가
> `access-control-allow-origin: https://ditto.pics` · `allow-credentials: true` 로 응답한다.
> 애플 네이티브 토큰 교환도 이 위에서 돈다 — 아래는 당시 기록으로 남긴다.
>
> ```bash
> curl -sI -X OPTIONS https://api.ditto.pics/api/v1/users/social-login/apple/native \
>   -H "Origin: https://ditto.pics" -H "Access-Control-Request-Method: POST" | grep -i allow-origin
> ```

BE 가 `https://ditto.pics` 를 CORS 에서 거부한다. **브라우저/웹뷰에서 나가는 모든 API 요청이
막힌다.** Origin 헤더 없이(=curl 기본) 부르면 정상 200 이라 서버 로그만으로는 드러나지 않는다.

| Origin | 결과 |
|---|---|
| `https://ditto.pics` | **403 Invalid CORS request** |
| `https://www.ditto.pics` | **403** |
| `https://test.ditto.pics` | 401 (CORS 통과 — 인증만 실패) |
| `http://localhost:3000` | 401 (CORS 통과) |

```bash
curl -o /dev/null -w "%{http_code}\n" https://api.ditto.pics/api/v1/system/state \
  -H "Origin: https://ditto.pics" -H "X-API-Key: <key>"    # 403
curl -o /dev/null -w "%{http_code}\n" https://api.ditto.pics/api/v1/system/state \
  -H "X-API-Key: <key>"                                     # 200
```

허용 목록이 **2026-08-26 Route53 이전 때 폐기된 `test.ditto.pics`** 에 머물러 있다.
그때 운영 도메인이 아펙스(`ditto.pics`)로 옮겨갔는데 CORS 만 따라오지 않았다 —
요청서 §C-4("도메인 확정 후 CORS 허용 origin 확인")가 처리되지 않은 것이다.

**증상**

- **앱**: 웹뷰 origin 이 `https://ditto.pics` 라 네이티브 로그인의 토큰 교환이
  `TypeError: Load failed` 로 죽는다 → 리다이렉트 폴백 → **카카오 로그인 화면이 두 번 뜬다.**
  네이티브 구간(카카오톡 전환·복귀·카카오 accessToken 발급)은 실기기에서 전부 검증했다.
- **웹**: 브라우저의 모든 API 호출 실패. 로그인 리다이렉트만 최상위 내비게이션이라 CORS 를
  타지 않아 살아 있었다.

**요청**: 허용 origin 에 `https://ditto.pics` · `https://www.ditto.pics` 추가.
`credentials: 'include'` 를 쓰므로 `allowCredentials: true` + **명시적 origin** 이어야 한다
(와일드카드 불가). 앱은 원격 URL 로드라 `capacitor://localhost` 는 필요 없다.

⚠️ 이것과 별개로 **웹 리다이렉트 콜백이 500/9999** 를 낸다(진짜 카카오 code 로 재현).
CORS 와 무관한 서버 내부 오류다.

---

## B. BE 무관 — 지금 할 수 있는 것

### B-1. OpenAPI 스펙 재생성

~~`https://api.ditto.pics/docs/openapi.yaml`로 교체 후 `npm run generate-client`.~~
**해결됨(2026-09-17) — 다만 재생성이 아니라 폐기로.**

`ditto-api.json`은 구 스펙이 맞다(v0.0.1, `/api/v1` 0개). 그런데 **라이브 스펙으로 재생성하면 안 된다.**
BE는 REST Docs(restdocs-api-spec)로 스펙을 만드는데 명명된 스키마가 없어, 생성기가
`api_v1_chat_rooms_roomId_votes_696220761` 같은 해시 이름을 뱉는다. 응답 형태가 바뀔 때마다
이름이 통째로 달라져 타입으로 쓸 수 없다.

대신 이렇게 정리했다:
- 생성된 `services/`는 **삭제했다.** 아무 데서도 호출하지 않는 죽은 코드였는데, 실제 서버에 없는
  경로(`/api/chat/group-rooms/...`)를 가리켜 그대로 부르면 404가 나는 함정이었다(BUG-082 작업 중 발견).
- `models/`(타입)와 `core/`(`client.ts`·`adminClient.ts`가 쓰는 request 래퍼)만 남겼다.
- 새 엔드포인트는 수기 레이어(`externalApiFetch`)로 붙인다. 이미 chat·vote·matching이 그 방식이다.

BE가 스키마 누락을 반영 완료했다([ditto-server#141](https://github.com/ditto-develop/ditto-server/pull/141)) —
`endedAt`·`endedReason`·`lastMessage.imageUrl`·`messages[].imageUrl` 포함, 같은 원인으로 빠져 있던
`respondedAt`·`readAt`·`rating`·`role` 등 총 11개 복구. **머지 후** 다시 받아 재생성할 것.

- ⚠️ `sourceType`은 description에만 `REMATCH`가 추가됐고 **타입 수준 enum으로는 안 내려온다**
  (코드젠 결과가 `string`). `'PERSONAL' | 'GROUP' | 'REMATCH'` 리터럴 유니온이 필요하면 BE에 알리면
  yaml 후처리를 붙여 준다. → **회신 필요.** 현재는 `features/chat/model/types.ts`가 수기 정본이다.
- 투표 UI는 §A-2에서 `externalApi`로 이관돼 generated client를 더 쓰지 않는다.
  **남은 소비자는 quiz·home·profile·system 4계열**이다
  (`MainSection`, `QuizPageClient`, `quiz/current`, `ProfileDetailModal`,
  `IntroNoteContainer`, `systemStateApi`, `externalApi`의 DTO 재사용).
  이들이 `/api/v1`로 옮겨가야 generated 레이어를 지울 수 있다.

### B-2. 설정 > 정보

- **공지사항 URL 미정** — `src/features/settings/model/externalLinks.ts`의 `notice`가 빈 문자열이라
  누르면 "준비 중입니다." 토스트가 뜬다. 주소가 나오면 넣으면 된다.
  (자주 묻는 질문은 Notion FAQ로 연결됨.)
- **앱 버전이 `v1.0.0` 하드코딩** — 실제 빌드 버전을 보여줄지 결정 필요.

### B-3. 미사용 라이브 엔드포인트

`POST /api/v1/users/me/blocks`(직접 차단; 현재는 신고 경유만), `GET /api/v1/quiz-sets/{id}`.
진입 UI가 없어 손대지 않았다.

### B-4. Q10 문구

서버가 `"Q10. 나를 한 단어로 표현한다면?"`, 최신 Figma는 `"나를 한 줄로 표현한다면?"`.
BE가 Figma에 맞춰 변경 예정. **반영 전까지 로컬 문구 우선 처리를 유지할 것**
(`features/profile/model/introNotes.ts`).

### B-5. 7004/7005 에러 코드 분기

현재는 방 목록에서 상태를 파생해 안내한다. 이미지 업로드 발급만 코드를 돌려주므로 실익이 적다.

### B-6. 가입 `age` — 하한값 vs 중앙값, **BE 회신 필요**

BE 위키 [[Frontend-Kakao-General-App-Guide]] §2 (2026-09-07):

> `age`는 지금처럼 **구간 중앙값**을 보내면 됩니다(20~24 → 22, 25~29 → 27 … 60 이상 → 60).
> 서버 문서에 "20, 25, 30…"으로 적혀 있던 건 오기라 이번에 정정했습니다

FE 는 **하한값**을 보낸다 — `toAgeBucket`(`src/shared/lib/age.ts`)이
`[60, 50, 45, 40, 35, 30, 25, 20]` 중 하한을 고른다(`toAgeBucket(27) === 25`).

한 바퀴 돌아 어긋난 것이다. FE 는 원래 중앙값을 보냈고, 서버 문서의 "20, 25, 30…"을
보고 하한값으로 바꿨다(`Tutorial.tsx` 주석에 그 경위가 남아 있었다). 그런데 BE 는 그 문서가
오기였다고 정정했다.

**영향은 처음 적은 것보다 작다.**

- 표시는 무관하다. `formatAgeRange`(`src/shared/lib/formatAge.ts`)는 값을 **구간으로 분류**하므로
  22 든 25 든 "20~24세"/"25~29세"로 옳게 나온다. Tutorial 주석에 있던
  "`formatAgeRange` 가 하한값을 전제한다"는 **사실이 아니었고**, 이번에 고쳤다.
- 매칭도 대부분 상쇄된다. BE 필터가 나이차 10 이내이고 두 사람 모두 같은 방식으로
  버킷되므로, 하한이든 중앙이든 **차이값은 거의 같다.** 어긋나는 곳은 폭이 다른 구간
  (5년 구간들 vs 10년짜리 `50~59`) 경계뿐이다.

**그래도 추정해서 바꾸지 않는다.** 위키의 예시가 셋뿐인데(22 / 27 / 60) FE 구간에는 45·50 이
있고 55 가 없어 `45~49`·`50~59` 의 중앙값이 정해지지 않는다. 애초에 구간 격자가 5년 단위가
맞는지도 확인이 필요하다. → **BE 에 전체 매핑표를 받고 나서 `toAgeBucket` 한 곳만 고친다.**

### B-7. 가입 필수값 가드 — ✅ 적용 완료 (2026-09-07)

같은 위키 §2 로 `gender`·`age` 가 가입 필수가 됐다(누락 시 `0001`). FE 는 값이 없으면
`age: 0` · `gender: ""` 로 요청을 보내고 있었다.

정상 흐름에서는 Step2 검증이 둘 다 보장하지만 **그 검증을 건너뛰는 경로가 둘 있었다** —
`handleNext` 의 `if (step2Ref.current && ...)` 는 참조가 비면 통째로 건너뛰고,
`handleSkip`(소개노트 건너뛰기)은 검증 없이 곧장 가입을 쏜다. 그 경우 서버가 거절하고
사용자에게는 "회원가입 중 문제가 발생했어요"라는 원인 없는 문구만 보인다.

→ 요청 직전 한 곳(`Tutorial.tsx` goNextStep)에서 막고 무엇을 채워야 하는지 알린다.


---

## C. 배포 후 눈으로 확인할 것

- 그룹 방이 채팅 목록에 뜨고 `/chat/group/{roomId}`로 열리는지
- 그룹 방 STOMP 실시간 수신(폴링이 없으므로 안 되면 메시지가 안 온다)
- 개방 전 방의 **대기중** 배지, 종료 방의 **종료** 필터
- 1:1 '대화방 나가기' → 실제 종료 반영
- 홈 대화 카드가 가로로 넘치지 않는지(360·390·430px)
- 하단 탭이 새로고침 후에도 활성 표시되는지
- 알림센터 목록·필터·읽음
- 1:1 채팅 메뉴 → 신고하기가 `/report?userId=..`로 열리는지
- **그룹 투표 생성** — 장소 검색(카카오 SDK 직접 호출)이 실기기·앱 웹뷰에서 뜨는지.
  E2E로 고정하지 못한 유일한 구간이다(§A-2).
- 그룹 투표 배너 → 제출 → 결과 → 마감, 그리고 마감 후 '투표 만들기'가 다시 열리는지
- 그룹 '대화방 나가기' → 남은 인원에게 `MEMBER_LEFT` 안내가 뜨고 방이 유지되는지
  (2명까지 유지, 1명 남으면 해체)
- 어드민 시각 조정 상태에서 채팅 전송 — BE가 서버 측을 고쳤다(2026-08-26 회신).
  `deriveRoomState`의 `openedByOverride` 보정은 그대로 두었다(있어도 무해).
  실제로 불필요해졌는지는 오버라이드를 걸어 눈으로 확인할 것.
