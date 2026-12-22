"use client";

import { useEffect, useMemo, useState } from "react";
import type { KeyboardEvent, Ref } from "react";
import styled, { css, keyframes } from "styled-components";

import { MINIMUM_MATCHES, formatPeoplePerHundred, formatQuizPercent } from "@/features/web-quiz/model/quiz";
import type { QuizChoice, QuizQuestion } from "@/features/web-quiz/model/quiz";
import { trackEvent } from "@/shared/lib/analytics";
import type { WebQuizResultAction } from "@/shared/lib/analytics";
import { Body1Normal, Body2Normal, Button, Caption1, Display1, Label1Normal } from "@/shared/ui";

const headlineLines = [`나와 ${MINIMUM_MATCHES}개 이상 같은 답을 한 사람을`, "만날 확률은..."];
const narrationLines = [
  "단순한 우연일까요, 가치관의 일치일까요?",
  "같은 답을 고른 사람들은 당신처럼 생각하고,",
  "웃고, 고민하는 사람들일지도 몰라요.",
];
const promptLine = "나와 같은 사람들, 만나볼까요?";

/*
 * 확률은 결과 화면에 들어오자마자 보이고, 그 아래 줄글은 한 줄씩 읽을 시간을 두고 올라온다.
 * 한 줄을 읽는 시간은 글자 수로 잡는다. 화면을 누르면 남은 연출을 건너뛴다.
 */
const easeOut = "cubic-bezier(0.25, 0.65, 0.35, 1)";
const lineRiseMs = 800;
const headlineGapMs = 350;
const numberStartMs = 700;
const countDurationMs = 1200;
const captionStartMs = numberStartMs + countDurationMs + 100;
const msPerCharacter = 50;
const minimumReadMs = 800;
const beatMs = 400;

function readingMs(text: string): number {
  return Math.max(minimumReadMs, text.length * msPerCharacter);
}

function buildTimeline(caption: string) {
  let at = captionStartMs + readingMs(caption) + beatMs;
  const narration = narrationLines.map((line) => {
    const start = at;
    at += readingMs(line);
    return start;
  });
  at += beatMs;
  const prompt = at;
  at += readingMs(promptLine);

  return { headline: [0, headlineGapMs], caption: captionStartMs, narration, prompt, actions: at };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** playing: 줄글이 올라오는 중(버튼은 아직 못 누른다) · ready: 버튼까지 올라옴 · settled: 연출 없이 최종 화면 */
type Phase = "playing" | "ready" | "settled";

type WebQuizResultProps = {
  questions: readonly QuizQuestion[];
  answers: readonly QuizChoice[];
  probability: number;
  /** 처음 보는 결과에서만 true. 마운트할 때 한 번만 읽는다. */
  animate: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  onDownload: () => void;
  onShare: () => void;
  onRestart: () => void;
};

export function WebQuizResult({
  questions,
  answers,
  probability,
  animate,
  headingRef,
  onDownload,
  onShare,
  onRestart,
}: WebQuizResultProps) {
  const caption = formatPeoplePerHundred(probability);
  const timeline = useMemo(() => buildTimeline(caption), [caption]);
  const [phase, setPhase] = useState<Phase>(() => (animate && !prefersReducedMotion() ? "playing" : "settled"));

  useEffect(() => {
    if (phase !== "playing") return;
    const timer = window.setTimeout(() => setPhase("ready"), timeline.actions);
    return () => window.clearTimeout(timer);
  }, [phase, timeline.actions]);

  function skip() {
    if (phase === "playing") setPhase("settled");
  }

  function skipWithKey(event: KeyboardEvent) {
    if (["Enter", " ", "Escape", "Tab"].includes(event.key)) skip();
  }

  function track(action: WebQuizResultAction, then: () => void) {
    trackEvent("web_quiz_result_click", { action });
    then();
  }

  return (
    <Result data-settled={phase === "settled" || undefined} onClick={skip} onKeyDown={skipWithKey}>
      <Story>
        <Answer>
          <Headline as="h1" ref={headingRef} tabIndex={-1}>
            <RevealLine $delayMs={timeline.headline[0]}>{headlineLines[0]}{" "}</RevealLine>
            <RevealLine $delayMs={timeline.headline[1]}>{headlineLines[1]}</RevealLine>
          </Headline>
          <ResultMetric>
            <AnimatedPercent probability={probability} animate={phase !== "settled"} />
            <Label1Normal $weight="bold" $color="var(--color-semantic-label-neutral)">
              <RevealLine $delayMs={timeline.caption}>{caption}</RevealLine>
            </Label1Normal>
          </ResultMetric>
        </Answer>

        <Narration>
          {narrationLines.map((line, index) => (
            <RevealLine key={line} $delayMs={timeline.narration[index]}>{line}</RevealLine>
          ))}
        </Narration>
      </Story>

      <Footer>
        <Body2Normal $align="center">
          <RevealLine $delayMs={timeline.prompt}>{promptLine}</RevealLine>
        </Body2Normal>

        <RevealBlock $delayMs={timeline.actions} inert={phase === "playing"}>
          <Actions>
            <ConfirmButton type="button" $variant="solid" $size="large" onClick={() => track("yes", onDownload)}>
              네
            </ConfirmButton>
            <ShareButton type="button" $variant="text" onClick={() => track("share", onShare)}>
              친구에게만 공유할래요
            </ShareButton>
          </Actions>
          <Breakdown
            onToggle={(event) => {
              if (event.currentTarget.open) trackEvent("web_quiz_result_click", { action: "breakdown" });
            }}
          >
            <summary>
              <span>질문별로 보기</span>
              <span>질문별로 보기 접기</span>
            </summary>
            <BreakdownCard>
              <QuestionList>
                {questions.map((question, index) => {
                  const choice = answers[index];

                  return (
                    <QuestionRow key={question.id}>
                      <QuestionLabel>
                        <Caption1 as="span" aria-hidden="true" $color="var(--color-semantic-label-alternative)">
                          {String(index + 1).padStart(2, "0")}
                        </Caption1>
                        <Caption1 as="span">{question.text}</Caption1>
                      </QuestionLabel>
                      <ChoiceLabel>
                        <Label1Normal as="span" $weight="bold">{choice.text}</Label1Normal>
                        <Label1Normal as="span" $weight="bold">{Math.round(choice.ratio * 100)}%</Label1Normal>
                      </ChoiceLabel>
                      <RatioTrack aria-hidden="true">
                        <RatioFill $ratio={choice.ratio} />
                      </RatioTrack>
                    </QuestionRow>
                  );
                })}
              </QuestionList>
              <Caption1 $color="var(--color-semantic-label-neutral)">지난주 디토 정규 퀴즈 응답 기준</Caption1>
            </BreakdownCard>
            <RestartButton type="button" $variant="text" $size="small" onClick={() => track("restart", onRestart)}>
              다시 풀기
            </RestartButton>
          </Breakdown>
        </RevealBlock>
      </Footer>
    </Result>
  );
}

function AnimatedPercent({ probability, animate }: { probability: number; animate: boolean }) {
  const [displayed, setDisplayed] = useState(0);

  useEffect(() => {
    if (!animate) return;
    let start: number | undefined;
    let frame: number;

    function update(now: number) {
      start ??= now;
      const elapsed = Math.max(0, now - start - numberStartMs);
      const progress = Math.min(elapsed / countDurationMs, 1);
      setDisplayed(probability * (1 - (1 - progress) ** 3));
      if (progress < 1) frame = window.requestAnimationFrame(update);
    }

    frame = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(frame);
  }, [probability, animate]);

  return (
    <ResultNumber as="output" aria-label={formatQuizPercent(probability)} aria-live="off">
      <span aria-hidden="true">{formatQuizPercent(animate ? displayed : probability)}</span>
    </ResultNumber>
  );
}

const lineIn = keyframes`
  from {
    opacity: 0;
    transform: translateY(var(--space-3));
  }
`;

const fillIn = keyframes`
  from {
    transform: scaleX(0);
  }
`;

const reveal = css<{ $delayMs: number }>`
  @media (prefers-reduced-motion: no-preference) {
    animation: ${lineIn} ${lineRiseMs}ms ${easeOut} ${({ $delayMs }) => $delayMs}ms backwards;
  }

  [data-settled] & {
    animation: none;
  }
`;

const RevealLine = styled.span<{ $delayMs: number }>`
  display: block;
  ${reveal}
`;

const RevealBlock = styled.div<{ $delayMs: number }>`
  ${reveal}
`;

const Result = styled.section`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-10);
  width: 100%;
  max-width: 460px;
  margin-inline: auto;
  padding-block: var(--space-6) var(--space-2);
  word-break: keep-all;
`;

const Story = styled.div`
  display: grid;
  gap: var(--space-12);
  margin-block: auto;
`;

const Answer = styled.div`
  display: grid;
  gap: var(--space-3);
`;

const Headline = styled(Body1Normal)`
  text-align: center;
  color: var(--color-semantic-label-strong);
`;

const ResultMetric = styled.div`
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  text-align: center;
`;

const ResultNumber = styled(Display1)`
  color: var(--color-atomic-brickRed-60);
  font-variant-numeric: tabular-nums;

  @media (prefers-reduced-motion: no-preference) {
    animation: ${lineIn} ${lineRiseMs}ms ${easeOut} ${numberStartMs}ms backwards;
  }

  [data-settled] & {
    animation: none;
  }
`;

const Narration = styled(Body2Normal)`
  display: grid;
  gap: var(--space-2);
  text-align: center;
`;

const Footer = styled.div`
  display: grid;
  gap: var(--space-4);
`;

const Actions = styled.div`
  display: grid;
  gap: var(--space-2);
`;

const ConfirmButton = styled(Button)`
  border-radius: var(--space-1);
`;

const ShareButton = styled(Button)`
  color: var(--color-semantic-label-neutral);
  font-weight: var(--typography-body-1-normal-font-weight);
`;

const Breakdown = styled.details`
  margin-top: var(--space-4);
  border-top: 1px solid var(--color-semantic-line-normal-normal);
  text-align: center;

  > summary {
    padding-block: var(--space-3);
    cursor: pointer;
    list-style: none;
    color: var(--color-semantic-label-strong);
    font-size: var(--typography-label-1-normal-font-size);
    font-weight: var(--typography-label-1-normal-bold-font-weight);
    line-height: var(--typography-label-1-normal-line-height);
  }

  > summary::-webkit-details-marker {
    display: none;
  }

  > summary:focus:not(:focus-visible) {
    outline: none;
  }

  > summary > span:last-child,
  &[open] > summary > span:first-child {
    display: none;
  }

  &[open] > summary > span:last-child {
    display: inline;
  }
`;

const BreakdownCard = styled.div`
  margin-top: var(--space-2);
  padding: var(--space-6) var(--space-5);
  border-radius: var(--space-4);
  background-color: var(--color-semantic-static-white);
  text-align: start;
`;

const QuestionList = styled.ol`
  display: grid;
  gap: var(--space-5);
  padding: 0;
  margin: 0 0 var(--space-6);
  list-style: none;
`;

const QuestionRow = styled.li`
  display: grid;
  gap: var(--space-2);

  &:not(:last-child) {
    padding-bottom: var(--space-5);
    border-bottom: 1px solid var(--color-semantic-line-normal-alternative);
  }
`;

const QuestionLabel = styled.div`
  display: flex;
  gap: var(--space-3);
  align-items: baseline;
`;

const ChoiceLabel = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
`;

const RatioTrack = styled.span`
  display: block;
  height: var(--space-1);
  border-radius: var(--space-1);
  overflow: hidden;
  background-color: var(--color-semantic-fill-normal);
`;

const RatioFill = styled.span<{ $ratio: number }>`
  display: block;
  width: ${({ $ratio }) => $ratio * 100}%;
  height: 100%;
  border-radius: inherit;
  background-color: var(--color-atomic-neutral-50);
  transform-origin: left center;

  @media (prefers-reduced-motion: no-preference) {
    details[open] & {
      animation: ${fillIn} 650ms ${easeOut} backwards;
    }
  }
`;

const RestartButton = styled(Button)`
  margin-top: var(--space-5);
  color: var(--color-semantic-label-neutral);
  font-weight: var(--typography-body-1-normal-font-weight);
  text-decoration: underline;
`;
