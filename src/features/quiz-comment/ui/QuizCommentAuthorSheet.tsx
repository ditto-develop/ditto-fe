"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";

import { INTRO_NOTE_FIELDS } from "@/features/profile/model/introNotes";
import { ProfileIntroView } from "@/features/profile/ui/ProfileIntroView";
import { getQuizCommentAuthorProfile } from "@/features/quiz-comment/api/quizCommentApi";
import { QUIZ_COMMENT_ERROR_CODE } from "@/features/quiz-comment/model/errorCodes";
import type { QuizCommentAuthorProfile } from "@/features/quiz-comment/model/types";
import { QuizCommentSheet } from "@/features/quiz-comment/ui/QuizCommentSheet";
import { describeError, getApiErrorCode } from "@/shared/lib/api/apiError";
import { toAvatarImageUrl } from "@/shared/lib/avatar";
import { formatAgeRange } from "@/shared/lib/formatAge";
import { toInterestLabel, toLocationLabel, toOccupationLabel } from "@/shared/lib/profileLabels";
import { SkeletonBlock } from "@/shared/ui";

const DEFAULT_AVATAR = "/assets/avatar/m1.webp";

type QuizCommentAuthorSheetProps = {
  commentId: number;
  onClose: () => void;
};

type LoadState =
  | { status: "loading" }
  | { status: "loaded"; data: QuizCommentAuthorProfile }
  | { status: "error"; message: string };

/**
 * 댓글 작성자 프로필 시트(기획 QC-04). 매칭 후보에게 보이는 만큼(소개노트 미리보기)만 서버가 준다.
 * 일치도는 없다. 내 댓글은 이 시트 대신 프로필 탭으로 보낸다(호출부).
 */
export function QuizCommentAuthorSheet({ commentId, onClose }: QuizCommentAuthorSheetProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    getQuizCommentAuthorProfile(commentId)
      .then((data) => {
        if (!cancelled) setState({ status: "loaded", data });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[QuizCommentAuthorSheet] 조회 실패:", describeError(err));
        const unavailable = getApiErrorCode(err) === QUIZ_COMMENT_ERROR_CODE.UNAVAILABLE;
        setState({ status: "error", message: unavailable ? "볼 수 없는 프로필이에요" : "프로필을 불러오지 못했어요" });
      });
    return () => {
      cancelled = true;
    };
  }, [commentId]);

  return (
    <QuizCommentSheet label="작성자 프로필" onClose={onClose} testId="quiz-comment-author">
      {state.status === "loading" && <SkeletonBlock $width="100%" $height="240px" />}
      {state.status === "error" && <Message>{state.message}</Message>}
      {state.status === "loaded" && <AuthorProfile data={state.data} />}
    </QuizCommentSheet>
  );
}

function AuthorProfile({ data }: { data: QuizCommentAuthorProfile }) {
  const { profile, introNotes } = data;
  const metaText = [
    profile.age ? formatAgeRange(profile.age) : null,
    toGenderLabel(profile.gender),
    profile.location ? toLocationLabel(profile.location) : null,
    profile.occupation ? toOccupationLabel(profile.occupation) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const notes = introNotes.answers
    .filter((item) => item.answer.trim().length > 0)
    .map((item) => ({
      questionCode: item.questionCode,
      question: INTRO_NOTE_FIELDS.find((field) => field.code === item.questionCode)?.question ?? item.question,
      answer: item.answer,
    }));

  return (
    <ProfileIntroView
      avatarUrl={toAvatarImageUrl(profile.profileImageUrl) ?? DEFAULT_AVATAR}
      name={profile.nickname}
      metaText={metaText}
      rating={profile.rating ?? undefined}
      interests={(profile.interests ?? []).map(toInterestLabel)}
      introNotes={notes}
      // 서버가 미리보기 문항만 준다. "대화가 시작되면…" 안내는 댓글 자리에 맞지 않아 뺀다.
      showAllNotes
    />
  );
}

function toGenderLabel(gender: string | null): string | null {
  if (gender === "FEMALE") return "여성";
  if (gender === "MALE") return "남성";
  return null;
}

const Message = styled.p`
  margin: var(--space-8) 0;
  font-size: var(--typography-body-2-normal-font-size);
  line-height: var(--typography-body-2-normal-line-height);
  color: var(--color-semantic-label-alternative);
  text-align: center;
`;
