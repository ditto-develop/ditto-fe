"use client";

import styled from "styled-components";

import { toIntroNoteAnswers } from "@/features/profile/api/profileApi";
import { ProfileIntroView } from "@/features/profile/ui/ProfileIntroView";
import { useQuizCommentAuthorProfile } from "@/features/quiz-comment/hooks/useQuizCommentAuthorProfile";
import type { QuizCommentAuthorProfile } from "@/features/quiz-comment/model/types";
import { QuizCommentSheet } from "@/features/quiz-comment/ui/QuizCommentSheet";
import { DEFAULT_AVATAR_URL, toAvatarImageUrl } from "@/shared/lib/avatar";
import { formatAgeRange } from "@/shared/lib/formatAge";
import { toInterestLabel, toLocationLabel, toOccupationLabel } from "@/shared/lib/profileLabels";
import { SkeletonBlock } from "@/shared/ui";

type QuizCommentAuthorSheetProps = {
  commentId: number;
  onClose: () => void;
};

/**
 * 댓글 작성자 프로필 시트(기획 QC-04). 매칭 후보에게 보이는 만큼(소개노트 미리보기)만 서버가 준다.
 * 일치도는 없다. 내 댓글은 이 시트 대신 프로필 탭으로 보낸다(호출부).
 */
export function QuizCommentAuthorSheet({ commentId, onClose }: QuizCommentAuthorSheetProps) {
  const state = useQuizCommentAuthorProfile(commentId);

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
  const notes = toIntroNoteAnswers(introNotes.answers);

  return (
    <ProfileIntroView
      avatarUrl={toAvatarImageUrl(profile.profileImageUrl) ?? DEFAULT_AVATAR_URL}
      name={profile.nickname}
      metaText={metaText}
      rating={profile.rating ?? undefined}
      interests={(profile.interests ?? []).map(toInterestLabel)}
      introNotes={notes}
      // 서버가 미리보기 문항만 준다. "대화가 시작되면…" 안내는 댓글 자리에 맞지 않아 뺀다.
      showAllNotes
      // 소개 노트를 안 썼으면 노트 영역 없이 기본 정보만(기획 QC-04).
      hideEmptyNotes
    />
  );
}

function toGenderLabel(gender: string | null | undefined): string | null {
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
