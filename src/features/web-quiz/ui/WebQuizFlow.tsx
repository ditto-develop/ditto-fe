"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styled, { css, keyframes } from "styled-components";

import { ActionButton } from "@/components/input/Action";
import type { CurrentWebQuiz } from "@/features/web-quiz/hooks/useCurrentWebQuiz";
import { calculateMatchProbability, isRegularQuizDay } from "@/features/web-quiz/model/quiz";
import type { QuizChoice, QuizQuestion } from "@/features/web-quiz/model/quiz";
import { WebQuizResult } from "@/features/web-quiz/ui/WebQuizResult";
import { WebQuizShare } from "@/features/web-quiz/ui/WebQuizShare";
import { trackEvent } from "@/shared/lib/analytics";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/shared/lib/appStore";
import { Body1Normal, Button, Headline1, Title2 } from "@/shared/ui";

type Screen = "intro" | "questions" | "result" | "download";
type Direction = "forward" | "backward";

const choiceHoldMs = 460;
const questionExitMs = 300;
const easeOut = "cubic-bezier(0.25, 0.65, 0.35, 1)";
const noQuestions: readonly QuizQuestion[] = [];

type WebQuizFlowProps = {
  quiz: CurrentWebQuiz;
  onRetry: () => void;
};

export function WebQuizFlow({ quiz, onRetry }: WebQuizFlowProps) {
  const questions = quiz.status === "ready" ? quiz.questions : noQuestions;
  // 요일 안내는 기기 시계가 아니라 서버 시각(KST)을 따른다. 받은 순간의 차이를 더해 지금 서버 시각을 낸다.
  const serverOffsetMs = quiz.status === "ready" ? quiz.serverOffsetMs : 0;
  const [screen, setScreen] = useState<Screen>("intro");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizChoice[]>([]);
  const [direction, setDirection] = useState<Direction>("forward");
  const [pendingChoiceId, setPendingChoiceId] = useState<string | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  // 한 번 끝까지(또는 건너뛰어) 본 결과는 다시 들어와도 애니메이션 없이 바로 보여 준다.
  const [revealedResultKey, setRevealedResultKey] = useState<string | null>(null);
  // 정적 export 라 빌드 시각을 쓸 수 없다. 다운로드 화면에 들어오거나 탭으로 돌아올 때 다시 잰다.
  const [downloadCheckedAt, setDownloadCheckedAt] = useState<Date | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const choiceTimer = useRef<number | null>(null);
  const question = questions.at(index);
  const isChoosing = pendingChoiceId !== null;
  const markedChoiceId = pendingChoiceId ?? answers[index]?.id;
  const primaryChoiceId = markedChoiceId ?? question?.choices[0]?.id;
  const resultKey = answers.map((answer) => answer.id).join("|");

  useEffect(() => {
    if (screen !== "intro") heading.current?.focus();
  }, [screen, index]);

  useEffect(() => () => {
    if (choiceTimer.current !== null) window.clearTimeout(choiceTimer.current);
  }, []);

  useEffect(() => {
    if (screen !== "download") return;

    function refreshOnReturn() {
      if (document.visibilityState === "visible") setDownloadCheckedAt(new Date(Date.now() + serverOffsetMs));
    }

    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => document.removeEventListener("visibilitychange", refreshOnReturn);
  }, [screen, serverOffsetMs]);

  function handleBack() {
    if (choiceTimer.current !== null) return;

    setDirection("backward");
    if (screen === "download") {
      setScreen("result");
    } else if (screen === "result") {
      setRevealedResultKey(resultKey);
      setScreen("questions");
    } else if (index > 0) {
      setIndex(index - 1);
    } else {
      setScreen("intro");
    }
  }

  function advance(choice: QuizChoice) {
    setDirection("forward");
    setPendingChoiceId(null);
    setAnswers((previous) => {
      const updated = [...previous];
      updated[index] = choice;
      return updated;
    });

    if (index === questions.length - 1) {
      trackEvent("web_quiz_complete", { question_count: questions.length });
      setScreen("result");
    } else {
      setIndex(index + 1);
    }
  }

  function chooseAnswer(choice: QuizChoice) {
    if (choiceTimer.current !== null) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      advance(choice);
      return;
    }

    setPendingChoiceId(choice.id);
    choiceTimer.current = window.setTimeout(() => {
      choiceTimer.current = null;
      advance(choice);
    }, choiceHoldMs + questionExitMs);
  }

  function restart() {
    setAnswers([]);
    setIndex(0);
    setRevealedResultKey(null);
    setScreen("intro");
  }

  function openDownload() {
    setRevealedResultKey(resultKey);
    setDownloadCheckedAt(new Date(Date.now() + serverOffsetMs));
    setDirection("forward");
    setScreen("download");
  }

  const probability = screen === "result" ? calculateMatchProbability(answers.map((answer) => answer.ratio)) : null;
  const isQuizOpen = screen === "download" && downloadCheckedAt !== null && isRegularQuizDay(downloadCheckedAt);

  return (
    <QuizPage>
      <Header>
        {screen === "intro" ? (
          <BackButton as={Link} href="/download/" aria-label="다운로드 안내로 돌아가기">
            <Image src="/assets/web-quiz/back.svg" alt="" width={24} height={24} />
          </BackButton>
        ) : (
          <BackButton
            type="button"
            onClick={handleBack}
            disabled={isChoosing}
            aria-label={screen === "questions" ? "이전 문항" : "뒤로"}
          >
            <Image src="/assets/web-quiz/back.svg" alt="" width={24} height={24} />
          </BackButton>
        )}
      </Header>

      {screen === "intro" && (
        <>
          <EntryCentered>
            <IntroHeading as="h1">디토 질문, 먼저 풀어보기</IntroHeading>
            <IntroArtwork>
              <IntroImage
                src="/assets/web-quiz/intro.png"
                alt=""
                width={734}
                height={726}
                loading="eager"
                unoptimized
              />
              <IntroWordmark src="/assets/logo/ditto.svg" alt="" width={52} height={24} />
            </IntroArtwork>
          </EntryCentered>
          {/* 미게시·오류 안내 문구는 DS-1 확정 전 임시안이다. */}
          <EntryActions>
            {quiz.status === "unavailable" ? (
              <>
                <Body1Normal $align="center">
                  지금은 풀어볼 질문이 없어요.<br />
                  새 질문은 월요일에 열려요.
                </Body1Normal>
                <Button as={Link} href="/download/" $variant="solid" $size="large">
                  디토 앱 알아보기
                </Button>
              </>
            ) : quiz.status === "error" ? (
              <>
                <Body1Normal $align="center">
                  질문을 불러오지 못했어요.<br />
                  잠시 후 다시 시도해 주세요.
                </Body1Normal>
                <Button type="button" $variant="solid" $size="large" onClick={onRetry}>
                  다시 시도
                </Button>
              </>
            ) : (
              <>
                <Body1Normal $align="center">
                  지난주 디토 유저들이 답한 질문 12개.<br />
                  나와 같은 답을 한 사람, 얼마나 될까요?
                </Body1Normal>
                <Button
                  type="button"
                  $variant="solid"
                  $size="large"
                  disabled={quiz.status !== "ready"}
                  aria-busy={quiz.status === "loading"}
                  onClick={() => {
                    trackEvent("web_quiz_start", { question_count: questions.length });
                    setDirection("forward");
                    setScreen("questions");
                  }}
                >
                  {quiz.status === "loading" ? "질문을 불러오는 중이에요" : "시작하기"}
                </Button>
              </>
            )}
          </EntryActions>
        </>
      )}

      {screen === "questions" && question && (
        <QuestionStage key={question.id} $direction={direction}>
          <QuestionBody $leaving={isChoosing}>
            <Centered>
              <Headline1 aria-live="polite" $weight="medium">{index + 1} / {questions.length}</Headline1>
              <Title2 as="h1" ref={heading} tabIndex={-1} $align="center">{question.text}</Title2>
            </Centered>
            <ChoiceList>
              {question.choices.map((choice) => {
                const isChosen = pendingChoiceId === choice.id;
                const isDismissed = isChoosing && !isChosen;

                return (
                  <ChoiceButton
                    key={choice.id}
                    type="button"
                    variant={primaryChoiceId === choice.id ? "primary" : "secondary"}
                    $chosen={isChosen}
                    $dismissed={isDismissed}
                    aria-pressed={markedChoiceId === choice.id}
                    aria-hidden={isDismissed || undefined}
                    aria-disabled={isChoosing || undefined}
                    tabIndex={isChoosing ? -1 : undefined}
                    onClick={() => chooseAnswer(choice)}
                  >
                    {choice.text}
                  </ChoiceButton>
                );
              })}
            </ChoiceList>
          </QuestionBody>
        </QuestionStage>
      )}

      {probability !== null && (
        <WebQuizResult
          questions={questions}
          answers={answers}
          probability={probability}
          animate={revealedResultKey !== resultKey}
          headingRef={heading}
          onDownload={openDownload}
          onShare={() => setIsShareOpen(true)}
          onRestart={restart}
        />
      )}

      {screen === "download" && (
        <>
          <EntryCentered>
            <Title2 as="h1" ref={heading} tabIndex={-1} $align="center">
              {isQuizOpen ? "이번 주 질문 12개가 열려 있어요" : "다음 질문은 월요일에 열려요"}
            </Title2>
            <Body1Normal $align="center">
              {isQuizOpen
                ? "수요일 자정까지 답하면 목요일에 나와 답이 비슷한 사람을 알려드려요."
                : "앱에서 디토를 만나고 다음 주 퀴즈를 풀어보세요."}
            </Body1Normal>
          </EntryCentered>
          <EntryActions>
            <Button
              as="a"
              href={APP_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              $variant="solid"
              $size="large"
              onClick={() => trackEvent("web_quiz_store_click", { store: "app_store" })}
            >
              App Store에서 다운로드
            </Button>
            <Button
              as="a"
              href={PLAY_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              $variant="solid"
              $size="large"
              onClick={() => trackEvent("web_quiz_store_click", { store: "google_play" })}
            >
              Google Play에서 다운로드
            </Button>
          </EntryActions>
        </>
      )}

      {isShareOpen && probability !== null && (
        <WebQuizShare probability={probability} onClose={() => setIsShareOpen(false)} />
      )}
    </QuizPage>
  );
}

const riseIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(var(--space-4));
  }
`;

const questionIn = keyframes`
  from {
    opacity: 0;
    transform: translateX(var(--quiz-enter-x));
  }
`;

const questionOut = keyframes`
  to {
    opacity: 0;
    transform: translateY(calc(-1 * var(--space-2)));
  }
`;

const QuizPage = styled.main`
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 100dvh;
  overflow-x: clip;
  padding-block: env(safe-area-inset-top, 0px) calc(var(--space-10) + env(safe-area-inset-bottom, 0px));
  padding-inline: max(var(--space-6), calc((100% - 640px) / 2 + var(--space-6)));
  background: var(--color-semantic-background-elevated-alternative);
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  min-height: var(--space-11);
`;

const BackButton = styled(Button).attrs({ $variant: "text", $iconOnly: true, $size: "large" })`
  margin-inline-start: calc(-1 * var(--space-3));
`;

const Centered = styled.section`
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  padding-block: var(--space-8);
  text-wrap: pretty;
`;

const EntryCentered = styled(Centered)`
  @media (prefers-reduced-motion: no-preference) {
    animation: ${riseIn} 620ms ${easeOut} backwards;
  }
`;

const IntroHeading = styled(Title2)`
  position: absolute;
  width: var(--spacing-1px);
  height: var(--spacing-1px);
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;

const IntroArtwork = styled.div`
  position: relative;
  width: min(100%, 351px);
`;

const IntroImage = styled(Image)`
  display: block;
  width: 100%;
  height: auto;
`;

const IntroWordmark = styled(Image)`
  position: absolute;
  top: 26%;
  left: 47%;
  transform: translate(-50%, -50%) rotate(-7deg);
`;

const Actions = styled.div`
  display: grid;
  gap: var(--space-3);
`;

const EntryActions = styled(Actions)`
  @media (prefers-reduced-motion: no-preference) {
    animation: ${riseIn} 560ms ${easeOut} 120ms backwards;
  }
`;

const QuestionLayout = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
`;

const QuestionStage = styled(QuestionLayout)<{ $direction: Direction }>`
  @media (prefers-reduced-motion: no-preference) {
    --quiz-enter-x: ${({ $direction }) =>
      $direction === "forward" ? "var(--space-6)" : "calc(-1 * var(--space-6))"};
    animation: ${questionIn} 510ms ${easeOut} backwards;
  }
`;

const QuestionBody = styled(QuestionLayout)<{ $leaving: boolean }>`
  @media (prefers-reduced-motion: no-preference) {
    ${({ $leaving }) => $leaving && css`
      animation: ${questionOut} ${questionExitMs}ms ease-in-out ${choiceHoldMs}ms forwards;
    `}
  }
`;

const ChoiceList = styled(Actions)`
  gap: var(--space-4);

  @media (prefers-reduced-motion: no-preference) {
    animation: ${riseIn} 500ms ${easeOut} 80ms backwards;
  }
`;

const ChoiceButton = styled(ActionButton)<{ $chosen: boolean; $dismissed: boolean }>`
  box-sizing: border-box;
  justify-self: start;
  width: 82%;
  min-height: var(--space-12);
  padding: var(--space-2) var(--space-4);
  text-wrap: pretty;
  border-color: var(--color-semantic-primary-normal);
  opacity: ${({ $dismissed }) => ($dismissed ? 0 : 1)};
  pointer-events: ${({ $dismissed }) => ($dismissed ? "none" : "auto")};

  &:nth-child(even) {
    justify-self: end;
  }

  &[aria-disabled="true"] {
    cursor: default;
  }

  @media (prefers-reduced-motion: no-preference) {
    transition: opacity 260ms ${easeOut}, transform 360ms ${easeOut};
    transform: scale(${({ $dismissed, $chosen }) => ($dismissed ? 0.96 : $chosen ? 1.02 : 1)});
  }
`;
