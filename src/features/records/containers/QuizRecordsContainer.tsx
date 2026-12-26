"use client";

import { useRouter } from "next/navigation";
import styled from "styled-components";

import { MainBottomNav } from "@/app/home/MainBottomNav";
import { useHasMyQuizComments } from "@/features/quiz-comment/hooks/useHasMyQuizComments";
import { useQuizCommentNewReactionCount } from "@/features/quiz-comment/hooks/useQuizCommentNewReactionCount";
import { MY_QUIZ_COMMENTS_PATH } from "@/features/quiz-comment/lib/quizCommentPaths";
import { MyQuizCommentsEntry } from "@/features/quiz-comment/ui/MyQuizCommentsEntry";
import { useQuizRecords } from "@/features/records/hooks/useQuizRecords";
import { PastRecordCard } from "@/features/records/ui/PastRecordCard";
import { RecordsLoadError, RecordsTabSkeleton } from "@/features/records/ui/RecordsStates";
import { ThisWeekRecordCard } from "@/features/records/ui/ThisWeekRecordCard";
import { useFeatureFlag } from "@/shared/lib/hooks/useFeatureFlag";
import { EmptyState } from "@/shared/ui";

/**
 * 8.1 기록 탭 [3254:37041] — 이번 주 카드, 지난 퀴즈 목록. 상단 요약 3칸은 기획 요청(12/2)으로 뺐다.
 *
 * 목록은 서버가 최신 주부터 주고, 맨 위 카드는 서버의 `currentWeek` 가 가리키는 주다 —
 * 운영 주의 경계(월 00:00)를 FE 시계로 판정하지 않는다.
 *
 * 같은 주에 그룹과 1:1 을 둘 다 완주하면(시크릿 매칭, 그룹 미성사 → 금요일 1:1) `weeks[]` 에 그 주가 두 장 오고
 * `currentWeek.quizSetId` 는 그중 하나만 가리킨다. 그래서 이번 주 카드는 셋 id 가 아니라 그 셋의 주(`weekStartedOn`)로
 * 고른다 — 나머지 한 장이 "지난 퀴즈"로 내려가지 않게.
 */
export function QuizRecordsContainer() {
  const router = useRouter();
  const { data, loading, error, reload } = useQuizRecords();
  const quizCommentEnabled = useFeatureFlag("QUIZ_COMMENT");
  const hasMyComments = useHasMyQuizComments(quizCommentEnabled);
  const newCommentReactionCount = useQuizCommentNewReactionCount(quizCommentEnabled);

  const openRecord = (quizSetId: number) => router.push(`/records/${quizSetId}`);

  const currentWeek = data?.currentWeek ?? null;
  const weeks = data?.weeks ?? [];
  const currentWeekStartedOn = currentWeek
    ? (weeks.find((week) => week.quizSetId === currentWeek.quizSetId)?.weekStartedOn ?? null)
    : null;
  const current = currentWeekStartedOn ? weeks.filter((week) => week.weekStartedOn === currentWeekStartedOn) : [];
  const past = currentWeekStartedOn ? weeks.filter((week) => week.weekStartedOn !== currentWeekStartedOn) : weeks;

  return (
    <Page>
      <Header>
        <Title>퀴즈 기록</Title>
      </Header>

      <Body>
        {!data && loading && <RecordsTabSkeleton />}
        {!data && !loading && error && (
          <RecordsLoadError message="기록을 불러오지 못했어요." onRetry={reload} />
        )}

        {data && (
          <>
            {/* 퀴즈 결과 댓글(기획 QC-06). 내가 남긴 댓글이 있을 때만 이번 주 카드 위에 둔다. */}
            {hasMyComments && (
              <EntrySlot>
                <MyQuizCommentsEntry
                  newReactionCount={newCommentReactionCount}
                  onOpen={() => router.push(MY_QUIZ_COMMENTS_PATH)}
                />
              </EntrySlot>
            )}

            {/* 비어 있는 Top 도 Body 의 gap 을 먹어 지난 퀴즈가 내려간다 — 카드가 있을 때만 둔다. */}
            {currentWeek && current.length > 0 && (
              <Top>
                {current.map((record) => (
                  <ThisWeekRecordCard
                    key={record.quizSetId}
                    record={record}
                    currentWeek={currentWeek}
                    onOpen={openRecord}
                  />
                ))}
              </Top>
            )}

            {data.weeks.length === 0 && (
              <EmptySlot>
                <EmptyState
                  icon="content.documentText"
                  title="아직 기록이 없어요"
                  description="퀴즈를 끝까지 풀면 여기에 내 답이 쌓여요."
                />
              </EmptySlot>
            )}

            {past.length > 0 && (
              <PastSection aria-labelledby="records-past-heading">
                <SectionHeading id="records-past-heading">지난 퀴즈</SectionHeading>
                <PastList>
                  {past.map((record) => (
                    <PastRecordCard key={record.quizSetId} record={record} onOpen={openRecord} />
                  ))}
                </PastList>
              </PastSection>
            )}
          </>
        )}
      </Body>

      <MainBottomNav />
    </Page>
  );
}

const Page = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  background-color: var(--color-semantic-background-normal-normal);
`;

/* Figma Top Navigation(3254:37043) — 뒤로 버튼 없이 제목만 왼쪽에 둔다. 공용 TopNavigation 의
   왼쪽 정렬은 숨긴 뒤로 버튼 자리(24px)만큼 밀려 시안과 어긋나 따로 둔다. */
const Header = styled.header`
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  height: calc(var(--space-14) + env(safe-area-inset-top, 0px));
  padding: env(safe-area-inset-top, 0px) var(--space-4) 0;
  box-sizing: border-box;
  background-color: var(--color-semantic-background-normal-normal);
`;

const Title = styled.h1`
  margin: 0;
  font-size: var(--typography-heading-1-font-size);
  font-weight: var(--typography-heading-1-font-weight);
  line-height: var(--typography-heading-1-line-height);
  letter-spacing: var(--typography-heading-1-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

/* 하단 탭(MainBottomNav)이 position: fixed 로 덮으므로 그만큼 비운다(ChatListPageClient 와 같은 값). */
const Body = styled.main`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-5);
  width: 100%;
  max-width: var(--space-max);
  margin: 0 auto;
  padding: var(--space-1) 0 calc(72px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
`;

/* 이번 주 카드의 수첩 구멍이 카드 위로 튀어나와 있어 그만큼 더 띄운다. */
const EntrySlot = styled.div`
  padding: 0 var(--space-4);
  margin-bottom: var(--space-2);
`;

const Top = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: 0 var(--space-4);
`;

const EmptySlot = styled.div`
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: var(--space-8) var(--space-4);
`;

/* 지난 퀴즈는 시안에서 좌우 20px 이다(Contents 3254:37728 — margin/content). 위 카드(16px)와 다르다. */
const PastSection = styled.section`
  display: flex;
  flex-direction: column;
`;

const SectionHeading = styled.h2`
  margin: 0;
  padding: 0 var(--space-5);
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: var(--typography-label-1-normal-font-weight);
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-neutral);
`;

const PastList = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
`;
