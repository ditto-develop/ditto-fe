"use client";

import { MatchingDay } from "@/components/home/MatchingDay";
import { MatchingCardSkeleton } from "@/components/home/_parts/MatchingCardSkeleton";
import { matchAcceptedNotifKey, toJoinedGroupMembers } from "@/components/home/_parts/MatchingDay.helpers";
import { ThisWeekQuiz } from "@/components/home/ThisWeekQuiz";
import { TimeLine } from "@/components/home/Timeline";
import type { MatchingCardType } from "@/components/home/MatchingDay";
import { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useOnAppResume } from "@/shared/lib/hooks/useOnAppResume";
import { PullToRefresh } from "@/shared/ui";
import { QuizProgressDto } from "@/shared/lib/api/generated";
import type { SystemStateDto } from "@/shared/lib/api/generated";
import { getChatRooms } from "@/features/chat";
import type { ChatRoom } from "@/features/chat";
import type { GroupCandidateGroupDto, MatchCandidateDto } from "@/features/matching/api/matchingApi";
import { getGroupCandidates, getMatchCandidates, getMatchingStatus, isCurrentWeek } from "@/features/matching/api/matchingApi";
import { availableCandidates } from "@/features/matching/model/availableCandidates";
import {
  getExternalMyIntroNotes,
  getExternalQuizProgress,
  getExternalSystemState,
} from "@/shared/lib/api/externalApi";
import { useHomeReady } from "@/context/HomeReadyContext";
import { useSearchParams, useRouter } from "next/navigation";
import { useToast } from "@/context/ToastContext";
import { describeError } from "@/shared/lib/api/apiError";
import { useGroupName } from "@/features/matching/hooks/useGroupName";
import { isGroupMatchFailed } from "@/features/matching/model/groupMatchState";
import { useSecretMatchingStatus } from "@/features/matching/hooks/useSecretMatchingStatus";
import { isSecretMatchingCardState } from "@/features/matching/model/secretMatching";
import { SecretMatchingHome } from "@/components/home/SecretMatchingHome";
import { useFeatureFlag } from "@/shared/lib/hooks/useFeatureFlag";

const MainSectionContainer = styled.div`
  /**
   * 하단 여백은 하단 탭(MainBottomNav)을 피하려는 값이다.
   * 탭의 실제 높이가 60px + 홈 인디케이터 인셋이라, 80px 고정이면 앱에서
   * 인셋만큼 카드 아래가 탭에 가린다.
   */
  padding: 16px 0 calc(64px + env(safe-area-inset-bottom, 0px));
  display: grid;
  /* 열 폭을 화면에 묶는다. 기본(auto) 열은 카드 안 가장 긴 글자만큼 넓어져 가로 스크롤이 생긴다. */
  grid-template-columns: minmax(0, 1fr);
  /* Figma 2.1 Home: 상단 내비→첫 카드 16px, 카드 사이 24px. */
  gap: 24px;
`;


type Period = "QUIZ" | "MATCHING" | "CHATTING";

function mapSystemPeriod(apiPeriod: SystemStateDto["period"]): Period {
  switch (apiPeriod) {
    case "QUIZ_PERIOD":
      return "QUIZ";
    case "MATCHING_PERIOD":
      return "MATCHING";
    case "CHATTING_PERIOD":
      return "CHATTING";
    default:
      throw new Error(`Unsupported system period: ${String(apiPeriod)}`);
  }
}

/** 방 목록은 최근 대화순이라 첫 번째가 가장 최근 방이다. */
async function getLatestChatRoom(): Promise<ChatRoom | undefined> {
  const rooms = await getChatRooms();
  return rooms[0];
}

/**
 * 이번 주 1:1 방. 매칭 기간(목)에는 1:1 만 열려 있고, 최근순 첫 방이 이번 주 월~수에 열린 재매칭 방일 수
 * 있어서 유형으로 고른다. 최근순이라 첫 PERSONAL 이 이번 주 방이다.
 */
async function getLatestPersonalChatRoom(): Promise<ChatRoom | undefined> {
  const rooms = await getChatRooms();
  return rooms.find((room) => room.sourceType === "PERSONAL");
}

/**
 * 그룹 주인데 1:1 도 늦게 푼 경우(시크릿 매칭, BE ADR 0053 — 그룹 미성사자는 금 00:00 부터 1:1 을 풀 수 있다)의
 * 1:1 쪽 데이터. 그룹 화면 상태(`candidates`·`hasAcceptedMatch`)와 섞지 않으려고 따로 든다 — 섞으면 그룹 주의
 * 매칭 카드가 1:1 수락 카드로 바뀐다. 시크릿 결과(SECRET_RESULT)와 늦은 1:1 성사 때만 쓴다.
 */
type LateOneToOne = {
  quizSetId: string;
  candidates: MatchCandidateDto[];
  hasAcceptedMatch: boolean;
  acceptedCandidate?: MatchCandidateDto;
};

/** 1:1 은 수락 즉시 방이 열린다(목요일 포함, BE 1:1 즉시 개방) — 요일과 상관없이 같은 문구다. */
const ACCEPTED_TOAST = "대화를 수락했어요! 지금 바로 대화를 시작해 보세요.";

export function MainSection() {
  const [period, setPeriod] = useState<Period | null>(null);
  const [isQuizComplete, setIsQuizComplete] = useState(false);
  // null = 소개 노트 조회 실패(개수를 모름). 퀴즈 진입을 막지 않는다.
  const [introNoteCount, setIntroNoteCount] = useState<number | null>(null);
  const [participantCount, setParticipantCount] = useState(0);
  const [matchType, setMatchType] = useState<MatchingCardType>("beforematch");
  const [candidates, setCandidates] = useState<MatchCandidateDto[]>([]);
  const [quizSetId, setQuizSetId] = useState<string>("");
  const [hasAcceptedMatch, setHasAcceptedMatch] = useState(false);
  const [acceptedCandidate, setAcceptedCandidate] = useState<MatchCandidateDto | undefined>(undefined);
  /**
   * 이번 주가 그룹 주인지. 그룹 화면 상태는 전부 `groups[0]`에서 나온다 —
   * 매칭 상태(`/matching/status`)의 groupJoined/groupJoinPending/groupDeclined 는 쓰지 않는다
   * (BE 위키 Frontend-Group-Matching-Guide §화면 상태 판단).
   */
  const [isGroupWeek, setIsGroupWeek] = useState(false);
  const [groups, setGroups] = useState<GroupCandidateGroupDto[]>([]);
  const [chatRoom, setChatRoom] = useState<ChatRoom | undefined>(undefined);
  const [lateOneToOne, setLateOneToOne] = useState<LateOneToOne | null>(null);
  const [loading, setLoading] = useState(true);
  const [acceptedToastPending, setAcceptedToastPending] = useState(false);
  const { setHomeReady } = useHomeReady();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { showToast } = useToast();
  const secretMatchingEnabled = useFeatureFlag("SECRET_MATCHING");
  const { status: secretStatus, reload: reloadSecretStatus } = useSecretMatchingStatus(secretMatchingEnabled);

  // 대화 수락 후 홈으로 돌아왔을 때 스낵바 표시
  useEffect(() => {
    if (searchParams.get("accepted") !== "true") return;
    // MatchingDay의 매칭 완료 알림과 같은 내용이므로, 본 것으로 마킹해 중복 toast를 막는다
    const storedQuizSetId = sessionStorage.getItem("currentQuizSetId");
    if (storedQuizSetId) localStorage.setItem(matchAcceptedNotifKey(storedQuizSetId), "1");
    setAcceptedToastPending(true);
    router.replace("/home");
  }, [searchParams, router]);

  /** 수락 토스트는 홈 로딩이 끝난 뒤 띄운다 — 스켈레톤 위에 떴다가 카드가 밀고 들어오지 않게. */
  useEffect(() => {
    if (!acceptedToastPending || loading) return;
    setAcceptedToastPending(false);
    showToast(ACCEPTED_TOAST, "success");
  }, [acceptedToastPending, loading, showToast]);


  /**
   * 마운트 시 1회, 그리고 당겨서 새로고침·앱 복귀 때 다시 호출된다(아래 `refresh`).
   * setter만 참조하므로 의존성 없이 고정된 참조를 유지한다.
   */
  const load = useCallback(async () => {
    try {
        // 기간 판정·매칭 후보·소개노트는 서로 의존하지 않는다. 순차로 기다리면 홈 카드가
        // 그만큼 늦게 뜨므로 같이 쏜다. 퀴즈 기간에는 후보 조회 1건이 버려지지만,
        // 매칭/대화 기간(카드가 무거운 쪽)의 왕복이 한 번 줄어드는 편이 낫다.
        const [systemState, candidateResult, groupResult, introNotes] = await Promise.all([
          getExternalSystemState(),
          getMatchCandidates().catch(() => null),
          getGroupCandidates().catch(() => null),
          getExternalMyIntroNotes().catch(() => null),
        ]);

        const fetchedPeriod = mapSystemPeriod(systemState.period);
        setPeriod(fetchedPeriod);

        if (introNotes) {
          setIntroNoteCount(introNotes.completedCount);
        }

        if (fetchedPeriod === "QUIZ") {
          const progress = await getExternalQuizProgress();
          if (progress) {
            setIsQuizComplete(
              progress.status === QuizProgressDto.status.COMPLETED
            );
            setParticipantCount(progress.participantCount ?? 0);
          }
          return;
        }

        /**
         * MATCHING or CHATTING: 이번 주가 1:1인지 그룹인지 가른다.
         *
         * 두 엔드포인트는 **이번 운영 주에** 내가 완주한 퀴즈셋만 본다(BE PR #176 / ADR 0026).
         * 이번 주에 안 푼 타입은 404(`0004`)라 응답이 오는 쪽이 곧 이번 주 트랙이다 —
         * 예전의 "퀴즈셋 ID가 큰 쪽" 추측은 더 이상 필요 없다. 캐시된 지난 주 응답만
         * 걸러 내려고 `weekStartedOn` 을 system/state 와 한 줄 대조한다.
         *
         * 그룹이 이번 주면 후보가 0개여도 그룹 경로로 판정해야 한다 — 그래야 지난 주
         * 1:1 후보가 되살아나지 않는다.
         */
        const currentWeekStartedOn = systemState.weekStartedOn;
        const groupThisWeek =
          groupResult !== null && isCurrentWeek(groupResult.weekStartedOn, currentWeekStartedOn)
            ? groupResult
            : null;
        const candidateThisWeek =
          candidateResult !== null && isCurrentWeek(candidateResult.weekStartedOn, currentWeekStartedOn)
            ? candidateResult
            : null;

        if (groupThisWeek) {
          setIsGroupWeek(true);
          setQuizSetId(groupThisWeek.quizSetId);
          setGroups(groupThisWeek.groups);
          const [latestChatRoom, lateStatus] = await Promise.all([
            fetchedPeriod === "CHATTING"
              ? getLatestChatRoom().catch(() => undefined)
              : Promise.resolve(undefined),
            // 같은 주에 1:1 도 늦게 풀었을 때만 있다(LateOneToOne 주석). 실패해도 그룹 화면은 그대로다.
            candidateThisWeek
              ? getMatchingStatus(candidateThisWeek.quizSetId).catch(() => null)
              : Promise.resolve(null),
          ]);
          if (latestChatRoom) setChatRoom(latestChatRoom);
          if (candidateThisWeek) {
            setLateOneToOne({
              quizSetId: candidateThisWeek.quizSetId,
              candidates: availableCandidates(candidateThisWeek.quizSetId, candidateThisWeek.candidates, lateStatus),
              hasAcceptedMatch: lateStatus?.hasAcceptedMatch ?? false,
              acceptedCandidate: lateStatus?.acceptedMatchUserId
                ? candidateThisWeek.candidates.find((c) => c.userId === lateStatus.acceptedMatchUserId)
                : undefined,
            });
          }
          return;
        }

        // 이번 주 후보가 없으면(퀴즈 미응시 등) 더 볼 것 없이 failmatch.
        if (!candidateThisWeek) {
          setMatchType("failmatch");
          return;
        }

        try {
          const { quizSetId: fetchedQuizSetId } = candidateThisWeek;
          setQuizSetId(fetchedQuizSetId);

          // 매칭 상태와 최신 채팅방도 서로 독립이라 함께 기다린다. 1:1 방은 수락 즉시 열리므로
          // 매칭 기간(목)에도 방을 읽는다 — 성사 카드가 대화 카드로 그려진다.
          const [status, latestChatRoom] = await Promise.all([
            getMatchingStatus(fetchedQuizSetId),
            (fetchedPeriod === "CHATTING" ? getLatestChatRoom() : getLatestPersonalChatRoom()).catch(
              () => undefined,
            ),
          ]);

          const { hasAcceptedMatch: accepted, acceptedMatchUserId } = status;
          const fetchedCandidates = availableCandidates(fetchedQuizSetId, candidateThisWeek.candidates, status);
          setCandidates(fetchedCandidates);

          setHasAcceptedMatch(accepted);
          if (accepted && acceptedMatchUserId) {
            const found = fetchedCandidates.find(c => c.userId === acceptedMatchUserId);
            setAcceptedCandidate(found);
          }
          if (fetchedCandidates.length === 0) setMatchType("failmatch");
          // 대화 기간에는 매칭이 확정된 경우만 표시
          else if (fetchedPeriod === "CHATTING" && !accepted) setMatchType("failmatch");
          else setMatchType("one");
          if (latestChatRoom) setChatRoom(latestChatRoom);
        } catch (err: unknown) {
          // 매칭 상태 조회 실패 → failmatch
          console.error("[MainSection] 매칭 상태 조회 실패, failmatch로 폴백:", describeError(err));
          setMatchType("failmatch");
        }
    } catch (err: unknown) {
      console.error("[MainSection] 홈 데이터 로딩 실패:", describeError(err));
    } finally {
      setLoading(false);
      setHomeReady(true);
    }
  }, [setHomeReady]);

  useEffect(() => {
    // 마운트 시 리셋: 홈으로 다시 진입할 때 Splash가 다시 뜨도록
    setHomeReady(false);
    void load();
  }, [load, setHomeReady]);

  /**
   * 홈은 폴링하지 않는다(2026-10-04). 상대 수락·그룹 성사·참여 인원·최신 대화방은
   * 사용자가 당겨서 새로고침하거나 앱으로 돌아올 때 다시 읽는다. 둘이 겹치면(복귀 신호가
   * 둘 오거나 복귀 직후 당기면) 진행 중인 로딩을 같이 기다린다.
   */
  const inFlightRef = useRef<Promise<void> | null>(null);
  const refresh = useCallback(() => {
    inFlightRef.current ??= Promise.all([load(), reloadSecretStatus()])
      .then(() => undefined)
      .finally(() => {
        inFlightRef.current = null;
      });
    return inFlightRef.current;
  }, [load, reloadSecretStatus]);

  useOnAppResume(() => {
    void refresh();
  });

  // 그룹 카드·모달의 그룹 이름. 훅이라 아래 조기 반환보다 위에 둔다.
  const groupName = useGroupName(isGroupWeek ? quizSetId : null);

  /*
   * 로딩 중에는 카드 자리를 스켈레톤으로 잡아둔다. 스플래시가 2.5초에 먼저 걷혀도
   * 타임라인만 덩그러니 남았다가 카드가 뒤늦게 밀고 들어오는 일이 없다.
   * 시크릿 매칭 상태를 묻는 중이면(퀴즈 기간 제외) 그것도 기다린다 — 안 기다리면 기존 카드가 떴다가 바뀐다.
   */
  const secretPending = secretStatus === undefined && period !== "QUIZ";
  if (loading || secretPending) {
    return (
      <MainSectionContainer>
        <TimeLine />
        <MatchingCardSkeleton />
      </MainSectionContainer>
    );
  }

  // 기간 조회 자체가 실패한 경우: 무한 스켈레톤 대신 타임라인만 남긴다.
  // 당겨서 새로고침으로 다시 시도할 수 있다.
  if (period === null) {
    return (
      <PullToRefresh onRefresh={refresh}>
        <MainSectionContainer><TimeLine /></MainSectionContainer>
      </PullToRefresh>
    );
  }

  /**
   * 그룹 화면은 `groups[0]`만으로 전부 갈린다(BE 위키 §화면 상태 판단).
   * - 후보 없음 → 매칭 실패
   * - PENDING → 매칭 결과(거절하기만. 거절하지 않으면 금 00:00에 참여로 처리된다, #397)
   * - ACCEPTED && !isFormed → 참여함 · 인원 대기(예전 앱에서 수락한 경우)
   * - ACCEPTED && isFormed → 매칭 완료
   * 대화 기간에는 성사된 그룹을 수락한 경우만 남긴다. 마감에 자동 참여한 사람도 서버가
   * `ACCEPTED` 로 바꿔 주므로 같은 기준이다.
   */
  const activeGroup = groups[0];
  const groupMatchType: MatchingCardType = isGroupMatchFailed(activeGroup, period === "CHATTING")
    ? "failmatch"
    : "many";

  const resolvedMatchType = isGroupWeek ? groupMatchType : matchType;
  const resolvedCandidates = isGroupWeek ? (activeGroup?.members ?? []) : candidates;

  /**
   * 거절한 그룹은 서버 목록에서도 사라진다. 다음 후보가 있으면 추가 요청 없이 이어서 보여 준다.
   *
   * 시크릿 매칭 상태도 다시 읽는다. 초대에 답하지 않은 그룹 완주자는 `NONE` 이지만 거절하면 그 자리에서
   * 1:1 을 풀 수 있게 되어 서버가 `ELIGIBLE` 을 준다 — 기획의 "거절 직후 홈 카드를 SM-01 로"다. 카드는
   * 그룹 화면 상태가 아니라 이 서버 상태로만 띄운다(BE 위키 Frontend-Secret-Matching-Guide §1, #393).
   */
  const handleGroupDeclined = () => {
    setGroups((prev) => prev.slice(1));
    void reloadSecretStatus();
  };

  /**
   * 다른 탭·기기에서 먼저 응답했거나 주가 바뀌어 서버와 어긋났을 때(0003/5005/5006/5008).
   * 에러를 띄우는 대신 목록을 다시 받아 화면을 맞춘다. 그룹 상태가 바뀌었으니 시크릿 상태도 같이 읽는다.
   */
  const refreshGroups = async () => {
    const [result] = await Promise.all([
      getGroupCandidates().catch(() => null),
      reloadSecretStatus(),
    ]);
    setGroups(result?.groups ?? []);
  };

  /**
   * 시크릿 매칭(IMP-2). 금·토 20:00 1:1 추가 라운드. 서버 `SECRET_MATCHING` 플래그(또는 테스터 모드) 뒤에 있고,
   * 상태는 서버가 KST 로 정해 준다(ditto-server 위키 Frontend-Secret-Matching-Guide §1). 상단 타임라인은 그대로 둔다.
   *
   * 시크릿 화면은 **"진행 중인 매칭이 없어요"(failmatch) 자리만** 갈아 끼운다. 기존 화면이 정규 후보·성사 카드를
   * 그리고 있으면 그대로다 — 서버는 목요일 정규 후보가 있어도 아직 성사 전이면 목 00:00 부터 `AUTO_ENTERED` 를
   * 주는데, 그 카드로 덮으면 목요일 정규 결과로 가는 길이 사라진다(기획: 월~수 정규 매칭은 건드리지 않는다).
   *  - ELIGIBLE·WAITING·AUTO_ENTERED·ENDED → 시크릿 카드(시안 A~D)
   *  - SECRET_RESULT → 기존 1:1 후보 카드(남은 시간은 월요일까지) → 결과 화면
   *  - NONE·실패 → 지금 화면 그대로
   * 그룹 주에 늦게 푼 1:1 이 성사되면 서버는 `NONE` 을 준다. 그때는 상태와 상관없이 1:1 대화 카드로 바꿔 그린다
   * (그룹 화면은 인원 미달이라 "매칭 없음"이다).
   */
  const renderSecretMatching = (isChatTime: boolean, onStartChat?: () => void) => {
    if (resolvedMatchType !== "failmatch") return null;
    if (isGroupWeek && lateOneToOne?.hasAcceptedMatch) {
      return (
        <MatchingDay
          isChatTime={isChatTime}
          matchType="one"
          buttonState="primary"
          candidates={lateOneToOne.candidates}
          hasAcceptedMatch
          acceptedCandidate={lateOneToOne.acceptedCandidate}
          chatRoom={chatRoom}
          quizSetId={lateOneToOne.quizSetId}
          onStartChat={onStartChat}
        />
      );
    }
    if (!secretStatus) return null;
    const { state } = secretStatus;
    if (isSecretMatchingCardState(state)) {
      return <SecretMatchingHome state={state} status={secretStatus} introNoteCount={introNoteCount} />;
    }
    if (state !== "SECRET_RESULT") return null;
    const oneToOne: LateOneToOne | null = isGroupWeek
      ? lateOneToOne
      : { quizSetId, candidates, hasAcceptedMatch, acceptedCandidate };
    if (!oneToOne || oneToOne.hasAcceptedMatch || oneToOne.candidates.length === 0) return null;
    return (
      <MatchingDay
        isChatTime={false}
        secretRound
        matchType="one"
        buttonState="primary"
        candidates={oneToOne.candidates}
        quizSetId={oneToOne.quizSetId}
      />
    );
  };

  const getChatPath = (room: ChatRoom) =>
    room.sourceType === "GROUP"
      ? `/chat/group/${room.roomId}`
      : `/chat/one-on-one/${room.roomId}`;

  /**
   * 방은 서버가 만든다 — 1:1은 매칭 수락 즉시(목요일 포함), 그룹은 정원이 차는 즉시.
   * 클라가 방을 만드는 경로는 없으므로 아직 안 보이면 다시 읽어 본다.
   */
  const handleStartChat = async () => {
    try {
      const room =
        chatRoom ?? (await (period === "CHATTING" ? getLatestChatRoom() : getLatestPersonalChatRoom()));
      if (!room) {
        showToast("아직 대화방이 열리지 않았어요. 잠시 후 다시 시도해주세요.", "error");
        return;
      }

      setChatRoom(room);
      router.push(getChatPath(room));
    } catch {
      showToast("채팅방을 열 수 없어요. 잠시 후 다시 시도해주세요.", "error");
    }
  };

  /**
   * 1:1 이 성사됐으면 매칭 기간(목)에도 대화 카드로 그린다 — 방이 수락 즉시 열린다.
   * 그룹은 그대로 금 00:00 에 열리므로 매칭 기간에는 "매칭 완료"(잠긴 버튼) 카드다.
   */
  const oneToOneChatOpen = !isGroupWeek && hasAcceptedMatch;

  const ControlSection = () => {
    switch (period) {
      case "QUIZ":
        return <ThisWeekQuiz iscomplete={isQuizComplete} introNoteCount={introNoteCount} participantCount={participantCount} />;
      case "MATCHING":
        return renderSecretMatching(false) ?? (
          <MatchingDay
            isChatTime={oneToOneChatOpen}
            matchType={resolvedMatchType}
            buttonState="primary"
            candidates={resolvedCandidates}
            hasAcceptedMatch={hasAcceptedMatch}
            acceptedCandidate={acceptedCandidate}
            chatRoom={oneToOneChatOpen ? chatRoom : undefined}
            onStartChat={oneToOneChatOpen ? handleStartChat : undefined}
            group={activeGroup}
            onGroupDeclined={handleGroupDeclined}
            onGroupStale={refreshGroups}
            quizSetId={quizSetId}
            groupName={groupName}
          />
        );
      case "CHATTING": {
        return renderSecretMatching(true, handleStartChat) ?? (
          <MatchingDay
            isChatTime={true}
            matchType={resolvedMatchType}
            buttonState="primary"
            candidates={isGroupWeek ? toJoinedGroupMembers(resolvedCandidates, chatRoom) : resolvedCandidates}
            hasAcceptedMatch={hasAcceptedMatch}
            acceptedCandidate={acceptedCandidate}
            chatRoom={chatRoom}
            groupName={groupName}
            onStartChat={handleStartChat}
          />
        );
      }
      default:
        return null;
    }
  };

  return (
    <PullToRefresh onRefresh={refresh}>
      <MainSectionContainer>
        <TimeLine />
        {/* 카드를 래퍼로 감싸지 않는다. animation/transform이 걸린 래퍼는 position:fixed
            자식(그룹 매칭 결과 모달 등)의 컨테이닝 블록이 돼서 모달이 어긋난다. */}
        {ControlSection()}
      </MainSectionContainer>
    </PullToRefresh>
  );
}
