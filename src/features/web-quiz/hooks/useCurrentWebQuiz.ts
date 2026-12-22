"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchCurrentWebQuiz } from "@/features/web-quiz/api/webQuizApi";
import { serverClockOffsetMs, toQuizQuestions } from "@/features/web-quiz/model/currentQuiz";
import type { QuizQuestion } from "@/features/web-quiz/model/quiz";

export type CurrentWebQuiz =
  | { status: "loading" }
  | { status: "ready"; questions: QuizQuestion[]; serverOffsetMs: number }
  | { status: "unavailable" }
  | { status: "error" };

/**
 * 페이지에 들어올 때 한 번 받아 이 페이지가 열려 있는 동안 쓴다. 풀던 도중 월요일 00:00 이 지나도
 * 문항과 비율이 바뀌지 않는다. 실패하면 retry 로 다시 받는다.
 */
export function useCurrentWebQuiz(): [CurrentWebQuiz, () => void] {
  const [quiz, setQuiz] = useState<CurrentWebQuiz>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    fetchCurrentWebQuiz().then(
      (response) => {
        if (cancelled) return;
        const questions = response.quizSet ? toQuizQuestions(response.quizSet) : null;
        setQuiz(
          questions
            ? { status: "ready", questions, serverOffsetMs: serverClockOffsetMs(response.serverTime, Date.now()) }
            : { status: "unavailable" },
        );
      },
      () => {
        if (!cancelled) setQuiz({ status: "error" });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setQuiz({ status: "loading" });
    setAttempt((count) => count + 1);
  }, []);

  return [quiz, retry];
}
