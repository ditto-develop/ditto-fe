"use client";

import { useMemo } from "react";
import styled from "styled-components";

import { INTRO_NOTE_FIELDS } from "@/features/profile/model/introNotes";
import type { RatingSummary } from "@/features/profile/model/types";
import { StarIcon } from "@/shared/ui";

type IntroNotePreviewItem = {
    questionCode?: string;
    question: string;
    answer: string;
};

export interface ProfileIntroViewProps {
    avatarUrl: string;
    name: string;
    rating?: number | string;
    metaText: string; // e.g. "30-34세 · 여성 · 서울 · 유통/판매"
    interests: string[];
    introNotes: IntroNotePreviewItem[];
    ratingSummary?: RatingSummary | null;
    hasBottomButton?: boolean;
    /**
     * 소개노트 전체 공개(Figma 3.2 소개노트 - 매칭(만남) 완료).
     * 매칭이 성사되면 대화 기간을 기다리는 동안에도 작성한 문항 전체를 문항 순서대로 보여 주고,
     * "대화가 시작되면 더 볼 수 있어요" 안내는 뺀다. 기본은 미리보기(무작위 2개 + Q10).
     */
    showAllNotes?: boolean;
    /** 보일 소개 노트가 없으면 노트 카드를 그리지 않는다. 기본은 빈 카드를 그린다. */
    hideEmptyNotes?: boolean;
}

export function ProfileIntroView({
    avatarUrl,
    name,
    rating,
    metaText,
    interests,
    introNotes,
    ratingSummary,
    showAllNotes = false,
    hideEmptyNotes = false,
}: ProfileIntroViewProps) {
    const previewNotes = useMemo(
        () => (showAllNotes ? sortIntroNotesByQuestion(introNotes) : selectIntroNotePreview(introNotes)),
        [introNotes, showAllNotes],
    );
    // 서버는 공개 여부 플래그를 주지 않는다 — 기준은 totalCount >= publicThreshold 하나뿐이고,
    // 내 프로필(ReceivedRatingsCard)과 같은 판정이라 두 화면이 어긋나지 않는다.
    const publicRatingSummary =
        ratingSummary && ratingSummary.totalCount >= ratingSummary.publicThreshold
            ? ratingSummary
            : null;
    const ratingComments = publicRatingSummary?.ratings
        ?.map((item) => item.comment?.trim())
        .filter((comment): comment is string => Boolean(comment))
        .slice(0, 3) ?? [];
    const hiddenRatingCount = publicRatingSummary
        ? Math.max(publicRatingSummary.totalCount - ratingComments.length, 0)
        : 0;

    return (
        <>
            <ProfileSection>
                <AvatarWrapper>
                    <AvatarImg src={avatarUrl} alt={name} />
                </AvatarWrapper>

                <NameRow>
                    <ProfileName>{name}</ProfileName>
                    {rating && (
                        <RatingBadge>
                            <RatingStar />
                            <RatingText>{Number(rating).toFixed(1)}</RatingText>
                        </RatingBadge>
                    )}
                </NameRow>

                {metaText && (
                    <ProfileMeta>{metaText}</ProfileMeta>
                )}

                {interests.length > 0 && (
                    <InterestRow>
                        {interests.map((interest) => (
                            <InterestBadge key={interest}>{interest}</InterestBadge>
                        ))}
                    </InterestRow>
                )}
            </ProfileSection>

            {!(hideEmptyNotes && previewNotes.length === 0) && (
                <QnACard $compact={Boolean(publicRatingSummary)}>
                    <TicketDeco src="/assets/decoration/deco.svg" alt="" />
                    <QnABody $compact={Boolean(publicRatingSummary)}>
                        {previewNotes.map((item, i) => (
                            <IntroQAItem key={item.questionCode ?? item.question} data-testid="intro-note-preview-item">
                                <IntroQAQuestion>{item.question}</IntroQAQuestion>
                                <IntroQAAnswer>{item.answer}</IntroQAAnswer>
                                {i < previewNotes.length - 1 && <QnADivider $compact={Boolean(publicRatingSummary)} />}
                            </IntroQAItem>
                        ))}
                        {!showAllNotes && (
                            <>
                                {previewNotes.length > 0 && <MoreDivider />}
                                <MoreIndicator $compact={Boolean(publicRatingSummary)}>
                                    <Dot /><Dot /><Dot />
                                </MoreIndicator>
                                <MoreText>
                                    대화가 시작되면 더 많은 질문과 답변을 볼 수 있어요
                                </MoreText>
                            </>
                        )}
                    </QnABody>
                </QnACard>
            )}

            {publicRatingSummary && (
                <RatingSummaryCard>
                    <RatingSummaryTitle>받은 평가</RatingSummaryTitle>
                    <RatingScoreRow>
                        <RatingStars aria-hidden="true">
                            {Array.from({ length: 5 }).map((_, index) => (
                                <RatingStarIcon key={index} />
                            ))}
                        </RatingStars>
                        <RatingScoreText>{publicRatingSummary.averageScore.toFixed(1)}</RatingScoreText>
                        <RatingCountText>({publicRatingSummary.totalCount})</RatingCountText>
                    </RatingScoreRow>
                    {ratingComments.length > 0 && (
                        <RatingChipRow>
                            {ratingComments.map((comment) => (
                                <RatingChip key={comment}>{comment}</RatingChip>
                            ))}
                            {hiddenRatingCount > 0 && <RatingMoreChip>+{hiddenRatingCount}</RatingMoreChip>}
                        </RatingChipRow>
                    )}
                </RatingSummaryCard>
            )}
        </>
    );
}

/** 문항 순서(Q1→Q10)로 정렬한다. 서버 응답 순서에 기대지 않는다. 모르는 문항은 뒤에 둔다. */
function sortIntroNotesByQuestion(introNotes: IntroNotePreviewItem[]): IntroNotePreviewItem[] {
    const orderOf = (item: IntroNotePreviewItem) => {
        const index = INTRO_NOTE_FIELDS.findIndex((field) => field.code === item.questionCode);
        return index === -1 ? INTRO_NOTE_FIELDS.length : index;
    };
    return [...introNotes].sort((a, b) => orderOf(a) - orderOf(b));
}

/** 성사 전 화면이 그리는 문항 수(Figma 3.2). 마지막 칸은 `one-word`(Q10) 고정이다. */
const INTRO_NOTE_PREVIEW_COUNT = 3;

/**
 * 미리보기 3문항.
 *
 * 성사 전 매칭 후보에게는 **서버가 이미 3문항으로 줄여서** 내려준다 —
 * 무작위 2문항 + `one-word`(고정 질문 순서라 마지막 칸)이고, (조회자, 대상자) 쌍마다
 * 결정적이라 새로고침해도 같은 문항이 온다(BE PR #173 · ADR 0025).
 * 그걸 FE가 다시 섞으면 그 결정성이 깨지므로 **받은 순서를 그대로 쓴다.**
 *
 * 아래 폴백은 전량(10문항)이 온 경우다 — 본인·매칭 성사 상대가 그렇고, 이때는
 * `showAllNotes` 경로로 가는 것이 보통이라 실제로는 거의 닿지 않는다.
 */
function selectIntroNotePreview(introNotes: IntroNotePreviewItem[]): IntroNotePreviewItem[] {
    if (introNotes.length <= INTRO_NOTE_PREVIEW_COUNT) return introNotes;

    const oneWordNote = introNotes.find((item) => item.questionCode === "one-word" || item.question.startsWith("Q10."));
    const candidates = introNotes.filter((item) => item !== oneWordNote);
    const shuffled = shuffleIntroNotes(candidates);

    return oneWordNote
        ? [...shuffled.slice(0, INTRO_NOTE_PREVIEW_COUNT - 1), oneWordNote]
        : shuffled.slice(0, INTRO_NOTE_PREVIEW_COUNT);
}

function shuffleIntroNotes(introNotes: IntroNotePreviewItem[]): IntroNotePreviewItem[] {
    const shuffled = [...introNotes];

    for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled;
}

const ProfileSection = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16px 16px 0;
  width: 100%;
  box-sizing: border-box;
  overflow: hidden;
  /* overflow: hidden 이라 min-height 가 0 이 된다. 스크롤 영역(flex column) 안에서 내용이 넘치면
     이 섹션이 세로로 눌리고 프사가 타원이 되므로 줄어들지 않게 막는다. */
  flex-shrink: 0;
`;

const AvatarWrapper = styled.div`
  width: 100px;
  height: 100px;
  flex-shrink: 0;
  border-radius: 50%;
  overflow: hidden;
  background-color: var(--color-semantic-background-normal-normal);
  border: 1px solid rgba(108, 101, 95, 0.08);
`;

const AvatarImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const NameRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
`;

const ProfileName = styled.span`
  font-size: var(--typography-title-3-font-size);
  font-weight: 700;
  color: var(--color-semantic-label-normal);
`;

const RatingBadge = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`;

/* 이름 옆 별. 숫자(label-1, 14px)와 같은 높이로 보이게 16px 상자에 넣는다(별 모양은 상자의 약 88%). */
const RatingStar = styled(StarIcon)`
  flex-shrink: 0;
  width: var(--space-4);
  height: var(--space-4);
  color: var(--color-semantic-status-positive);
`;

const RatingText = styled.span`
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 600;
  color: var(--color-semantic-status-positive);
`;

const ProfileMeta = styled.span`
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: 500;
  color: var(--color-semantic-label-alternative);
  text-align: center;
  line-height: 1.5;
  margin-top: 4px;
  width: 100%;
  max-width: 100%;
`;

const InterestRow = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 12px;
  justify-content: center;
  flex-wrap: wrap;
  width: 100%;
`;

const InterestBadge = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 6px;
  background-color: var(--color-semantic-fill-normal);
  font-size: var(--typography-label-2-font-size);
  font-weight: 500;
  color: var(--color-semantic-label-alternative);
`;

const QnACard = styled.div<{ $compact?: boolean }>`
  flex: 0 0 auto;
  min-height: ${({ $compact }) => ($compact ? "auto" : "0")};
  width: calc(100% - 32px);
  margin: ${({ $compact }) => ($compact ? "var(--space-5) var(--space-4) 0" : "32px 16px 0")};
  background-color: var(--color-semantic-background-elevated-alternative);
  border-radius: 12px;
  overflow: visible;
  display: flex;
  flex-direction: column;
`;

const TicketDeco = styled.img`
  width: auto;
  max-width: calc(100% - var(--space-12));
  height: auto;
  display: block;
  margin: 0 auto;
  transform: translateY(-50%);
  margin-bottom: -14px;
`;

const QnABody = styled.div<{ $compact?: boolean }>`
  padding: ${({ $compact }) => $compact ? "var(--space-5) var(--space-4)" : "var(--space-8) var(--space-4)"};
  display: flex;
  flex-direction: column;
`;

const IntroQAItem = styled.div`
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const IntroQAQuestion = styled.p`
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 600;
  color: var(--color-semantic-label-alternative);
  margin: 0;
`;

const IntroQAAnswer = styled.p`
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: 400;
  color: var(--color-semantic-label-normal);
  margin: 0;
  line-height: 1.5;
  padding: 0 16px;
`;

const QnADivider = styled.hr<{ $compact?: boolean }>`
  margin: ${({ $compact }) => ($compact ? "var(--space-4) 0" : "24px 0")};
  border: none;
  border-top: 1px dashed var(--color-semantic-line-normal-neutral);
  width: 100%;
`;

const MoreDivider = styled.hr`
  width: 100%;
  margin: var(--space-4) 0 0;
  border: 0;
  border-top: 1px dashed var(--color-semantic-line-normal-neutral);
`;

const MoreIndicator = styled.div<{ $compact?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: ${({ $compact }) => ($compact ? "var(--space-4) 0" : "var(--space-6) 0")};
`;

const Dot = styled.div`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--color-semantic-label-assistive);
`;

const MoreText = styled.span`
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 600;
  color: var(--color-semantic-label-alternative);
  text-align: center;
  width: 100%;
`;

const RatingSummaryCard = styled.section`
  width: calc(100% - 32px);
  margin: var(--space-4) var(--space-4) 0;
  padding: var(--space-4);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  background-color: var(--color-semantic-background-elevated-alternative);
  border-radius: 8px;
`;

const RatingSummaryTitle = styled.h2`
  margin: 0;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: var(--typography-label-1-normal-font-weight);
  line-height: var(--typography-label-1-normal-line-height);
  color: var(--color-semantic-label-alternative);
`;

const RatingScoreRow = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-1);
`;

const RatingStars = styled.div`
  display: flex;
  align-items: center;
  gap: var(--spacing-2px);
  margin-right: var(--space-2);
`;

/* Figma 별 Shape 24×24 */
const RatingStarIcon = styled(StarIcon)`
  flex-shrink: 0;
  width: var(--space-6);
  height: var(--space-6);
  color: var(--color-semantic-status-positive);
`;

const RatingScoreText = styled.span`
  font-size: var(--typography-headline-2-font-size);
  font-weight: var(--typography-headline-2-font-weight);
  line-height: var(--typography-headline-2-line-height);
  color: var(--color-semantic-label-neutral);
`;

const RatingCountText = styled.span`
  font-size: var(--typography-caption-1-font-size);
  font-weight: var(--typography-caption-1-font-weight);
  line-height: var(--typography-caption-1-line-height);
  color: var(--color-semantic-label-alternative);
`;

const RatingChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
`;

const RatingChip = styled.span`
  padding: var(--spacing-6px) var(--space-2);
  border-radius: 8px;
  background-color: var(--color-semantic-line-solid-alternative);
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: var(--typography-label-1-normal-font-weight);
  line-height: var(--typography-label-1-normal-line-height);
  color: var(--color-semantic-label-neutral);
`;

const RatingMoreChip = styled(RatingChip)`
  font-size: var(--typography-label-2-font-size);
  line-height: var(--typography-label-2-line-height);
  color: var(--color-semantic-label-alternative);
`;
