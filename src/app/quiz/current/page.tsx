"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import styled, { css, keyframes } from "styled-components";
import { EmptyState, Label1Normal, Label2, Title2, Title3 } from "@/shared/ui";
import { Nav } from "@/shared/ui";
import { ActionButton, ActionSheet } from "@/components/input/Action";
import { useRouter, useSearchParams } from "next/navigation";
import { QuizModal, QUIZ_SELECT_HOME_PATH } from "@/components/quiz/QuizModal";
import { QuizNotifyPrompt } from "@/components/quiz/QuizNotifyPrompt";
import {
  getExternalCurrentWeekQuizSets,
  getExternalQuizSetWithProgress,
  resetExternalQuizProgress,
  submitExternalQuizAnswer,
} from "@/shared/lib/api/externalApi";
import { API_ERROR_CODE, hasApiErrorCode } from "@/shared/lib/api/apiError";
import { getQuizSanctionMessage } from "@/features/sanction";
import { getSecretMatchingStatus } from "@/features/matching/api/secretMatchingApi";
import type { SecretRoundDay } from "@/features/matching/model/secretMatching";
import { LATE_QUIZ_SET_QUERY_KEY, toSecretRoundDay } from "@/features/matching/model/secretMatching";
import { useToast } from "@/context/ToastContext";
import { trackEvent } from "@/shared/lib/analytics";
import { useBackClose } from "@/shared/hooks/useBackClose";
import { goBackOr } from "@/shared/lib/navigation";
import type { CurrentWeekQuizSetDto, CurrentWeekQuizSetsResponseDto, QuizDto } from "@/shared/lib/api/generated";

// --- Types ---
// QuizData is now inferred from QuizDto

export default function Quiz() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <QuizContent />
    </Suspense>
  );
}

/**
 * 홈에서 고른 종류(type 쿼리)의 세트만 고른다. **다른 종류로 대체하지 않는다** —
 * 어드민이 그룹 세트만 활성화했을 때 1:1 을 고르면 그룹 퀴즈가 "1:1 매칭" 이름표를 달고
 * 나왔다(QA 2026-09-09). 종류 없이 들어오면 이 함수까지 오지 않고 홈 시트로 간다(QuizContent).
 */
function pickQuizSet(
  quizData: CurrentWeekQuizSetsResponseDto,
  matchingType: string,
): CurrentWeekQuizSetDto | undefined {
  return (quizData.quizSets ?? []).find((quizSet) => quizSet.matchingType === matchingType);
}

/**
 * 이번 주에 다른 유형을 이미 완주했다(4005). 그룹 완주자는 금 00:00 전이거나 성사된 그룹에 수락했으면 1:1 을 못
 * 푼다(서버 위키 Frontend-Secret-Matching-Guide §2). 그 답은 저장되지 않았다.
 */
const OTHER_TYPE_COMPLETED_TOAST = "이번 주에는 이미 다른 유형의 퀴즈를 완료했어요.";

/** 답이 저장되지 않아 더 풀어도 소용없는 제출 거절이면 안내 문구, 아니면 null. */
function blockedSubmitMessage(err: unknown): string | null {
  if (hasApiErrorCode(err, API_ERROR_CODE.QUIZ_OTHER_TYPE_ALREADY_COMPLETED)) return OTHER_TYPE_COMPLETED_TOAST;
  return null;
}

function QuizContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const matchingType = searchParams.get("type"); // 'ONE_TO_ONE' | 'GROUP' | null
  /**
   * 시크릿 매칭 늦은 응시(목~일). 홈 시크릿 카드의 [퀴즈 풀어보기]·[지난 퀴즈 풀어보기]만 이 값을 싣는다.
   * 목~일에는 `quiz-sets/current-week` 가 비어 있어 셋을 직접 읽는다(BE ADR 0053). 토 20:00 뒤 답은 기록에만 남는다(ADR 0061).
   */
  const lateQuizSetId = searchParams.get(LATE_QUIZ_SET_QUERY_KEY) || null;
  const isLate = lateQuizSetId !== null;
  /**
   * 종류도 늦은 응시 셋도 없이 들어왔다 = 퀴즈 알림(월 00:00 QUIZ_OPENED · 수 QUIZ_CLOSING_SOON)의 deepLink 다.
   * 서버는 1:1·그룹을 가리지 않고 `/quiz/current/` 하나만 싣는다. 예전에는 여기서 첫 세트(1:1)를 바로 열어
   * 종류를 고를 수 없었고, 그룹을 이미 완주한 사람에게도 1:1 문항이 떴다(제출은 4005 로 막힌다).
   * 홈의 종류 선택 시트로 보낸다 — 홈이 이번 주 완주 여부와 소개 노트 개수를 보고 시트·완료 카드·안내를 고른다.
   * 앱 안에서 이 화면으로 오는 길은 모두 type 을 싣는다(홈 시트, 늦은 응시).
   */
  const needsTypeSelection = !matchingType && !isLate;

  // --- State for API data, loading, and error ---
  const [quizData, setQuizData] = useState<CurrentWeekQuizSetsResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // --- State for quiz interaction ---
  const [currentStep, setCurrentStep] = useState(0);
  const [isFinish, setIsFinish] = useState(false);
  const [isModal, setIsModal] = useState(false);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [lateQuizzes, setLateQuizzes] = useState<QuizDto[] | null>(null);
  /** 제출이 막혔다(4005). 예약된 다음 문항·완료 화면 전환을 멈춘다. */
  const submitBlockedRef = useRef(false);
  /** 마지막 문항의 제출. 늦은 응시 완료 화면은 이게 끝난 뒤 다음 라운드를 다시 묻는다. */
  const [lastSubmission, setLastSubmission] = useState<Promise<unknown> | null>(null);

  useEffect(() => {
    let ignore = false;

    /*
     * 늦은 응시는 이어풀기 안내(QuizModal) 없이 첫 미응답 문항부터 이어 푼다 — 안내의 "새로 풀기"(reset)를
     * 이 구간에서는 서버가 받아 주지 않는다(BE #380).
     */
    const fetchLateQuiz = async (quizSetId: string) => {
      try {
        setLoading(true);
        const progress = await getExternalQuizSetWithProgress(quizSetId);
        if (ignore) return;
        setLateQuizzes(progress.quizzes);
        const firstUnanswered = progress.quizzes.findIndex((quiz) => !quiz.userAnswer);
        if (progress.quizzes.length > 0 && firstUnanswered === -1) setIsFinish(true);
        else if (firstUnanswered > 0) setCurrentStep(firstUnanswered);
      } catch {
        if (ignore) return;
        setError("퀴즈를 불러오지 못했어요.");
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    const fetchQuizData = async (type: string) => {
      try {
        setLoading(true);
        const response = await getExternalCurrentWeekQuizSets();
        if (ignore) return;
        setQuizData(response);

        /*
         * 이어풀기. 이미 답한 문항이 있으면 그 다음 문항에서 시작하고, 이어서 풀지 처음부터
         * 다시 할지 묻는다(Figma 1112:8841). 모두 답했으면 참여 완료 화면이다.
         * 진행 상황을 못 읽으면 처음부터 — 답은 재제출로 덮어써지므로 잃는 것은 없다.
         */
        const quizSet = pickQuizSet(response, type);
        if (!quizSet) return;
        try {
          const progress = await getExternalQuizSetWithProgress(quizSet.id);
          if (ignore) return;
          const answeredIds = new Set(
            progress.quizzes.filter((quiz) => quiz.userAnswer).map((quiz) => quiz.id),
          );
          const quizzes = quizSet.quizzes ?? [];
          const firstUnanswered = quizzes.findIndex((quiz) => !answeredIds.has(quiz.id));
          if (quizzes.length > 0 && firstUnanswered === -1) {
            setIsFinish(true);
          } else if (firstUnanswered > 0) {
            setCurrentStep(firstUnanswered);
            setIsModal(true);
          }
        } catch {
          // 처음부터 시작한다.
        }
      } catch (err: unknown) {
        if (!ignore) setError(err instanceof Error ? err.message : "An unknown error occurred.");
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    if (lateQuizSetId) void fetchLateQuiz(lateQuizSetId);
    else if (matchingType) void fetchQuizData(matchingType);

    return () => {
      ignore = true;
    };
  }, [matchingType, lateQuizSetId]);

  // replace — 뒤로가기로 이 빈 화면에 다시 오지 않게.
  useEffect(() => {
    if (needsTypeSelection) router.replace(QUIZ_SELECT_HOME_PATH);
  }, [needsTypeSelection, router]);

  // --- Derived State ---
  const selectedQuizSet = quizData && matchingType ? pickQuizSet(quizData, matchingType) : undefined;
  // 머리글 태그는 사용자가 홈에서 고른 종류(type 쿼리)다. 늦은 응시는 1:1 뿐이다.
  const matchingLabel = !isLate && matchingType === "GROUP" ? "그룹 매칭" : "1:1 매칭";
  const quizzes: QuizDto[] = isLate ? lateQuizzes ?? [] : selectedQuizSet?.quizzes || [];
  const currentQuiz = quizzes[currentStep];
  const isLastQuiz = currentStep === quizzes.length - 1;

  // --- Handlers ---
  const handleChoice = (choiceId: string) => {
    if (selectedChoiceId || !currentQuiz) return;

    setSelectedChoiceId(choiceId);

    // 서버에 답변 제출 (비동기, 실패해도 UI 진행)
    // 단, 제재(6008)는 답변이 저장되지 않으므로 사용자에게 알린다.
    // 다른 유형 완주(4005)도 답이 저장되지 않는다 — 더 풀어도 소용없으니 멈추고 홈으로 보낸다.
    const submission = submitExternalQuizAnswer(currentQuiz.id, choiceId);
    if (isLastQuiz) setLastSubmission(submission);
    submission.catch((err: unknown) => {
      const blockedMessage = blockedSubmitMessage(err);
      if (blockedMessage) {
        if (submitBlockedRef.current) return;
        submitBlockedRef.current = true;
        showToast(blockedMessage, "error");
        router.replace("/home");
        return;
      }
      const sanctionMessage = getQuizSanctionMessage(err);
      if (sanctionMessage) showToast(sanctionMessage, "error");
    });

    setTimeout(() => {
      if (submitBlockedRef.current) return;
      setIsFadingOut(true);
      setTimeout(() => {
        if (submitBlockedRef.current) return;
        if (!isLastQuiz) {
          setCurrentStep((prev) => prev + 1);
          setSelectedChoiceId(null);
          setIsFadingOut(false);
        } else {
          setIsFinish(true);
        }
      }, 300);
    }, 400);
  };

  /**
   * 뒤로가기 = 이전 문항. 다시 고르면 서버가 그 문항의 답을 덮어쓴다(재제출 허용).
   * 첫 문항에서는 화면을 나간다. 전환 애니메이션 중에는 무시한다 — 예약된 다음 문항 이동과
   * 겹치면 두 칸씩 움직인다.
   */
  const goPrevQuestion = () => {
    if (selectedChoiceId !== null) return;
    if (currentStep === 0) {
      goBackOr(router, "/home");
      return;
    }
    setIsFadingOut(false);
    setCurrentStep((prev) => prev - 1);
  };

  // 안드로이드 하드웨어 뒤로가기도 화면 안 뒤로 버튼과 같게. 첫 문항에서는 원래대로 화면을 나간다.
  useBackClose(!loading && !isFinish && !isModal && currentStep > 0, goPrevQuestion);

  /**
   * "새로 풀기": 이번 주 답변을 지우고 **이 퀴즈의 첫 문항부터** 다시 푼다.
   * 화면을 벗어나지 않는다 — 예전에는 홈의 종류 선택 시트로 보냈는데(?quiz=select),
   * 모달 문구("처음부터 다시 선택하려면")가 약속하는 것은 같은 퀴즈의 1번 문항이다.
   * 서버 답변을 지우지 않으면 다시 들어올 때마다 이 안내가 뜬다.
   */
  const handleRestart = async () => {
    // 초기화가 끝나기 전에 다시 누르면 reset 이 두 번 나간다.
    if (restarting) return;
    setRestarting(true);
    trackEvent("quiz_restart", {});
    try {
      await resetExternalQuizProgress();
    } catch {
      showToast("퀴즈를 초기화하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
      return;
    } finally {
      setRestarting(false);
    }
    setCurrentStep(0);
    setSelectedChoiceId(null);
    setIsFadingOut(false);
    setIsModal(false);
  };

  // --- Render logic ---
  if (needsTypeSelection) return null;

  if (loading) {
    return <div>Loading...</div>; // Or a proper loading spinner component
  }

  if (error) {
    return <div>Error: {error}</div>; // Or a proper error component
  }

  // 고른 종류의 세트가 이번 주에 없다. 다른 종류로 바꿔치기하지 않고 그대로 알린다.
  if (!isLate && matchingType && !selectedQuizSet) {
    return (
      <Page>
        <Nav prev={() => goBackOr(router, "/home")} label={matchingLabel} />
        <EmptySlot>
          <EmptyState
            icon="notification.clock"
            title={`이번 주 ${matchingLabel} 퀴즈가 아직 없어요`}
            description="다른 종류의 퀴즈를 골라 보세요."
          />
        </EmptySlot>
        <ActionSheet>
          <ActionButton onClick={() => router.push(QUIZ_SELECT_HOME_PATH)}>
            다른 퀴즈 고르기
          </ActionButton>
        </ActionSheet>
      </Page>
    );
  }

  if (!currentQuiz) {
    // This can happen if the API returns an empty quizzes array
    return <div>No quiz available at the moment.</div>;
  }

  return (
    <>
      {isModal && (
        <QuizModal
          isOpen={isModal}
          onClose={() => setIsModal(false)}
          onRestart={handleRestart}
          onContinue={() => setIsModal(false)}
        />
      )}
      {isFinish ? (
        <FinishView
          matchingLabel={matchingLabel}
          lateQuizSetId={lateQuizSetId}
          lastSubmission={lastSubmission}
        />
      ) : (
        <Page>
          <Nav
            prev={goPrevQuestion}
            label={matchingLabel}
          />
          <MainContainer>
            <ProgressBarContiner>
              <ProgressBar current={currentStep + 1} total={quizzes.length} />
            </ProgressBarContiner>

            <FadeWrapper $isFadingOut={isFadingOut} key={currentQuiz.id}>
              <ContentContainer>
                <Label1Normal $color="var(--color-semantic-status-positive)">
                  질문 {currentStep + 1}
                </Label1Normal>
                <Title2>{currentQuiz.question}</Title2>
              </ContentContainer>

              <ButtonContainer>
                {currentQuiz.choices.map((choice, index) => {
                  const isSelected = selectedChoiceId === choice.id;
                  const isUnselected = selectedChoiceId !== null && !isSelected;

                  return (
                    <AnimActionButton
                      key={choice.id}
                      variant={index === 1 ? "secondary" : "primary"}
                      onClick={() => handleChoice(choice.id!)} // choice.id could be undefined based on DTO
                      $isSelected={isSelected}
                      $isUnselected={isUnselected}
                    >
                      {choice.content}
                    </AnimActionButton>
                  );
                })}
              </ButtonContainer>
            </FadeWrapper>
          </MainContainer>
        </Page>
      )}
    </>
  );
}
// ... (STYLED COMPONENTS remain the same)
/* ------------------------------------------------------
 * STYLED COMPONENTS & ANIMATIONS
 * ------------------------------------------------------ */

const fadeIn = keyframes`
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
`;

const fadeOut = keyframes`
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(-10px); }
`;

/**
 * 화면을 정확히 뷰포트 높이에 맞춘다(Figma 1029:34704 — 질문은 가운데, 선택지는 맨 아래).
 * 예전에는 본문이 100vh 인 채 그 위에 내비게이션이 더해져 항상 한 화면만큼 더 스크롤됐다.
 */
const Page = styled.div`
  display: flex;
  flex-direction: column;
  height: 100dvh;
  overflow: hidden;
  background-color: var(--color-semantic-background-normal-normal);
`;

const EmptySlot = styled.div`
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
`;

// 전체 컨텐츠(질문+버튼)를 감싸는 래퍼 (페이지 전환 효과)
const FadeWrapper = styled.div<{ $isFadingOut: boolean }>`
  width: 100%;
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;

  // 기본적으로 등장할 때 Fade In (key가 바뀌면 재실행됨)
  animation: ${fadeIn} 0.5s ease-out forwards;

  // 다음 질문으로 넘어갈 때 Fade Out
  ${({ $isFadingOut }) =>
    $isFadingOut &&
    css`
      animation: ${fadeOut} 0.3s ease-in forwards;
    `}
`;

// 선택되지 않은 버튼이 사라지는 애니메이션
const AnimActionButton = styled(ActionButton)<{ $isSelected: boolean; $isUnselected: boolean }>`
  transition: opacity 0.3s ease, transform 0.3s ease, background-color 0.2s;

  /* 두 번째 선택지(secondary)는 첫 번째 버튼 배경과 같은 색의 테두리로 한 쌍처럼 보인다. */
  ${({ variant }) =>
    variant === "secondary" &&
    css`
      border-color: var(--color-semantic-primary-normal);
    `}

  ${({ $isUnselected }) =>
    $isUnselected &&
    css`
      opacity: 0; // 선택받지 못하면 사라짐
      pointer-events: none; // 클릭 불가
      transform: scale(0.95);
    `}

  ${({ $isSelected }) =>
    $isSelected &&
    css`
      opacity: 1; // 선택된 것은 유지
      transform: scale(1.02); // 살짝 강조
      z-index: 1;
    `}
`;

const MainContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  align-self: stretch;
  flex: 1 1 0;
  min-height: 0;
`;

const ProgressBarContiner = styled.div`
  display: flex;
  padding: var(--space-10-px, 10px) var(--space-4, 16px);
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  align-self: stretch;
`;

/* 남는 세로 공간을 모두 차지해 질문을 가운데 둔다. */
const ContentContainer = styled.div`
  display: flex;
  flex: 1 1 0;
  min-height: 0;
  padding: 0 var(--space-4, 16px);
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: var(--space-4, 16px);
  align-self: stretch;
  text-align: center;
`;

/* 선택지는 화면 맨 아래. 홈 인디케이터 인셋만큼 더 띄운다. */
const ButtonContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-self: stretch;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: var(--space-4, 16px) var(--space-4, 16px) calc(var(--space-4, 16px) + env(safe-area-inset-bottom, 0px));
`;

// --- ProgressBar Component (재사용) ---

interface ProgressBarProps {
  current: number;
  total: number;
}

const ProgressBar = ({ current, total }: ProgressBarProps) => {
  const percentage = total > 0 ? (current / total) * 100 : 0;

  return (
    <Container>
      <Label1Normal $weight="bold">
        {current}/{total} 질문 완료
      </Label1Normal>
      <Track>
        <Fill $percentage={percentage} />
      </Track>
    </Container>
  );
};

const Container = styled.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 0;
`;

const Track = styled.div`
  width: 100%;
  height: 4px;
  background-color: var(--color-semantic-fill-normal);
  border-radius: 2px;
  overflow: hidden;
`;

const Fill = styled.div<{ $percentage: number }>`
  width: ${({ $percentage }) => $percentage}%;
  height: 100%;
  background-color: var(--color-semantic-primary-normal); /* Fallback color added */
  border-radius: 2px;
  transition: width 0.3s ease-out;
`;


/** finish area */
const PageContainer = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100dvh; /* 화면 꽉 */
`;

const TopContainer = styled.div`
    display: flex;
    padding: 0 var(--space-4, 16px);
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    align-self: stretch;
`;

const LabelContainer = styled.div`
    display: flex;
`;

const CircleIconWrapper = styled.div`
  display: flex;
  justify-content: center; /* 가로 중앙 정렬 */
  align-items: center;     /* 세로 중앙 정렬 */

  width: 20px;             /* 원의 지름 (원하는 크기로 조절) */
  height: 20px;
  background-color: black; /* 검정 배경 */
  border-radius: 50%;      /* 완전한 원 */

  margin-top: 3px;
  margin-left: 8px;
`;

export const RandomImg = styled.img`
  width: 280px;
  height: 280px;
  aspect-ratio: 1/1;
`;

const MiddleContainer = styled.div`
  display: flex;
  padding: 0 var(--space-4, 16px);
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: var(--space-4, 16px);
  flex: 1 0 0;
  align-self: stretch;
`;

const getRandomImage = () => {
  const num = Math.floor(Math.random() * 10) + 1;
  return `/quiz/img/${num}.svg`;
};

/** 늦은 응시 완료 뒤 서버가 알려 준 다음 단계. `null` 이면 아직 묻는 중이다. */
type LateOutcome =
  /** 남은 시크릿 라운드가 있다. 요일을 못 읽으면 null 이고 화면은 "금·토"로 쓴다. */
  | { kind: "round"; roundDay: SecretRoundDay | null }
  /** 방금 마지막 답을 냈는데 토 20:00 라운드까지 끝났다(ENDED). 답은 매칭되지 않고 퀴즈 기록에만 남았다(서버 ADR 0061). */
  | { kind: "recordOnly" }
  /**
   * 이미 다 푼 셋을 다시 열었는데 이번 주 매칭이 끝났다(ENDED). 금요일에 풀어 라운드에 든 사람도 여기 오므로
   * "기록에만 저장됐어요"라고 단정하지 않는다.
   */
  | { kind: "ended" };

/**
 * 늦은 응시 완료 화면이 무엇을 안내할지. 서버가 준 상태로 정한다 — 제출이 금 20:00 을 넘겼으면 토요일 라운드이고,
 * 토 20:00 을 넘겼으면 남은 라운드가 없어 기록에만 남는다(홈 종료 카드의 [지난 퀴즈 풀어보기], 기획 [1129]).
 *
 * 서버 가이드(Frontend-Secret-Matching-Guide §2): 답 제출 응답에는 라운드 정보가 없어 **마지막 문항 제출이 끝난 뒤**
 * `secret-state` 를 다시 부른다. 제출보다 먼저 물으면 아직 완주 전 상태(ELIGIBLE)의 라운드를 읽는다.
 * 이미 다 풀어 둔 셋을 다시 열었으면(`after` 없음) 바로 묻는다. 묻지 못하면 라운드 안내로 둔다(예전 동작).
 */
function useLateQuizOutcome(enabled: boolean, after: Promise<unknown> | null): LateOutcome | null {
  const [outcome, setOutcome] = useState<LateOutcome | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (after ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => getSecretMatchingStatus())
      .then((status): LateOutcome => {
        if (status.state !== "ENDED") return { kind: "round", roundDay: toSecretRoundDay(status.nextRoundAt) };
        return after ? { kind: "recordOnly" } : { kind: "ended" };
      })
      .catch((): LateOutcome => ({ kind: "round", roundDay: null }))
      .then((next) => {
        if (alive) setOutcome(next);
      });
    return () => {
      alive = false;
    };
  }, [enabled, after]);
  return outcome;
}

const REGULAR_FINISH_LINES = [
  "목요일에 매칭 결과가 공개돼요.",
  "나와 같은 선택을 한 사람을 만날 수 있어요.",
  "조금만 기다려주세요!",
];

/**
 * 완료 화면 안내. 시안 E: 늦은 참여는 목요일 정규 결과가 아니라 금·토 저녁 8시 시크릿 매칭 결과를 기다린다.
 * 늦은 응시는 서버 답을 받기 전에는 비워 둔다 — 라운드 안내가 떴다가 "기록에 저장됐어요"로 바뀌지 않게.
 */
function finishLines(isLate: boolean, outcome: LateOutcome | null): string[] {
  if (!isLate) return REGULAR_FINISH_LINES;
  if (outcome === null) return [];
  switch (outcome.kind) {
    case "recordOnly":
      return ["이번 주 매칭은 끝나서 답은 퀴즈 기록에 저장됐어요.", "다른 사람들은 어떤 답을 골랐는지 확인해 보세요."];
    case "ended":
      return ["이번 주 매칭은 모두 끝났어요.", "퀴즈 기록에서 내 답을 확인해 보세요."];
    case "round":
      return [
        `${outcome.roundDay ?? "금·토"} 저녁 8시에 시크릿 매칭 결과가 공개돼요.`,
        "나와 같은 선택을 한 사람을 만날 수 있어요.",
        "조금만 기다려주세요!",
      ];
  }
}

function FinishView({
  matchingLabel,
  lateQuizSetId,
  lastSubmission,
}: {
  matchingLabel: string;
  /** 늦은 응시로 푼 셋. 정규 응시면 null. */
  lateQuizSetId: string | null;
  lastSubmission: Promise<unknown> | null;
}) {
  const router = useRouter();
  const [imgSrc] = useState(getRandomImage);
  const isGroup = matchingLabel === "그룹 매칭";
  const isLate = lateQuizSetId !== null;
  const lateOutcome = useLateQuizOutcome(isLate, lastSubmission);
  // 이번 주 매칭이 끝났으면 기다릴 결과가 없어 기록으로 보낸다.
  const showRecordLink = lateOutcome?.kind === "recordOnly" || lateOutcome?.kind === "ended";
  const lines = finishLines(isLate, lateOutcome);

    return(
        <PageContainer>
            <Nav
                close={()=>{router.push('/home')}}
            />
            <TopContainer>
                <LabelContainer>
                    <img
                      src={isGroup ? "/icons/content/people-green.svg" : "/icons/content/people-red.svg"}
                      alt=""
                    />
                    <Label2
                      style={{paddingTop: "4px", paddingLeft: "4px"}}
                      $color={isGroup
                        ? "var(--color-atomic-olive-60)"
                        : "var(--color-semantic-accent-foreground-vintagePink)"}
                    >
                      {matchingLabel}
                    </Label2>
                </LabelContainer>
                <LabelContainer>
                  <Title3>퀴즈 참여 완료</Title3>
                  <CircleIconWrapper>
                    <img src="/icons/status/check.svg" alt="" />
                  </CircleIconWrapper>
                </LabelContainer>
                <div data-testid="quiz-finish-lines">
                  {lines.map((line) => (
                    <Label1Normal key={line}>{line}</Label1Normal>
                  ))}
                </div>
            </TopContainer>

            <MiddleContainer>
              <RandomImg src={imgSrc} />
            </MiddleContainer>

            {showRecordLink && lateQuizSetId ? (
              // 기다릴 매칭이 없으니 알림 권한 대신 방금 푼 기록으로 보낸다.
              <ActionSheet layout="column">
                <ActionButton onClick={() => router.push(`/records/${lateQuizSetId}`)}>퀴즈 기록 보기</ActionButton>
              </ActionSheet>
            ) : (
              /* 매칭 알림이나 OS 알림 권한이 꺼져 있을 때만 묻는다(QuizNotifyPrompt). 늦은 응시는 서버 답을 받은 뒤 띄운다. */
              (!isLate || lateOutcome !== null) && (
                <QuizNotifyPrompt
                  defaultCaption={isLate ? "매칭되면 바로 알려드릴게요" : "결과를 놓치지 않도록 알려드릴게요"}
                />
              )
            )}
        </PageContainer>
    )
}
