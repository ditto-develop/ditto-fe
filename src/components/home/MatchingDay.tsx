"use client";

import { Card } from "@/components/display/Card";
import type { GroupCandidateGroupDto, MatchCandidateDto } from "@/features/matching/api/matchingApi";
import { formatAgeRange } from "@/shared/lib/formatAge";
import { toLocationLabel } from "@/shared/lib/profileLabels";
import type { ChatRoom } from "@/features/chat";
import { getLastMessagePreview } from "@/features/chat";
import { ActionButton } from "@/components/input/Action";
import { useTargetDayCountdown } from "@/lib/hooks/useKstCountdown";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/context/ToastContext";
import { BottomSheet } from "@/shared/ui";
import { GroupMatchingResultModal } from "@/components/home/GroupMatchingResultModal";
import { ProfileDetailModal, type ProfileDetailProfile } from "@/components/home/ProfileDetailModal";
import {
  AcceptedMatchCard,
  BeforeMatchCard,
  BottomSheetProfile,
  ChattingView,
  FailMatchCard,
  GroupJoinedCard,
  MatchingButton,
  MatchingCandidateCard,
} from "./_parts/MatchingDayCards";
import {
  ActionContainer,
  SelectableListItemContainer,
  SelectImgDiv,
} from "./_parts/MatchingDay.styles";
import {
  formatGender,
  getAvatarUrl,
  getMatchBadgeInfo,
  matchAcceptedNotifKey,
  type ButtonStateType,
  type MatchingCardType,
} from "./_parts/MatchingDay.helpers";

import { trackCardClick, useCardImpression } from "@/shared/lib/analytics";

export type { MatchingCardType } from "./_parts/MatchingDay.helpers";

export function MatchingDay({
  matchType,
  buttonState,
  isChatTime,
  candidates = [],
  hasAcceptedMatch = false,
  acceptedCandidate,
  group,
  onGroupDeclined,
  onGroupStale,
  chatRoom,
  quizSetId = "",
  groupName,
  onStartChat,
  secretRound = false,
}: {
  matchType: MatchingCardType;
  buttonState: ButtonStateType;
  isChatTime: boolean;
  /** 그룹 주에는 `group.members`가 그대로 들어온다(나는 빠진 구성원 목록). */
  candidates?: MatchCandidateDto[];
  hasAcceptedMatch?: boolean;
  acceptedCandidate?: MatchCandidateDto;
  /** 응답 대상 후보 그룹(`groups[0]`). 그룹 주가 아니면 undefined다. */
  group?: GroupCandidateGroupDto;
  onGroupDeclined?: () => void;
  /** 서버와 상태가 어긋났을 때(0003/5005/5006/5008) 후보 목록을 다시 받는다. */
  onGroupStale?: () => void;
  chatRoom?: ChatRoom;
  quizSetId?: string;
  /** 그룹 결과 모달의 그룹 이름("같은 {주제} 그룹"). 비우면 기본 문구를 쓴다. */
  groupName?: string;
  onStartChat?: () => void;
  /**
   * 시크릿 매칭(IMP-2) 라운드가 준 후보를 기존 후보 카드로 보여 줄 때. 금~일이라 `isChatTime` 은 false 로 넘기고,
   * 남은 시간은 대화가 끝나는 월요일 00:00 까지로 센다(후보 카드의 기본 목표는 목요일 매칭 기간의 금요일).
   */
  secretRound?: boolean;
}) {
  const router = useRouter();
  const [profileSelect, setProfileSelect] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<ProfileDetailProfile | null>(null);

  /** 매칭 완료(= 수락했고 성사됨). 거절·대기와 달리 카드가 통째로 바뀐다. */
  const groupJoined = group?.myStatus === "ACCEPTED" && group.isFormed;

  const { showToast } = useToast();
  const notifKey = quizSetId ? matchAcceptedNotifKey(quizSetId) : null;

  /**
   * 매칭 수락 알림: quizSetId 확정 후 localStorage 확인.
   * 1:1 방은 수락 즉시 열리므로(목요일 포함) 기간과 상관없이 "바로 대화"를 안내한다.
   */
  useEffect(() => {
    if (!notifKey) return;
    if (!hasAcceptedMatch || !acceptedCandidate) return;
    const seen = localStorage.getItem(notifKey);
    if (!seen) {
      showToast("상대방이 대화를 수락했어요! 지금 바로 대화를 시작해 보세요.", "success");
      localStorage.setItem(notifKey, "1");
    }
  }, [notifKey, hasAcceptedMatch, acceptedCandidate, showToast]);

  /**
   * 이 카드가 지금 어떤 모습인지. 아래 분기와 **같은 순서**로 판정해야 한다 —
   * 어긋나면 노출은 A 로, 클릭은 B 로 잡혀 클릭률이 통째로 틀어진다.
   */
  const cardState = (() => {
    if (groupJoined && !isChatTime && matchType === "many") return "group_joined";
    if (hasAcceptedMatch && acceptedCandidate && !isChatTime) return "accepted";
    if (matchType === "beforematch") return "beforematch";
    if (matchType === "failmatch") return "failmatch";
    if (secretRound) return `secret_${matchType}`;
    return isChatTime ? `chat_${matchType}` : matchType;
  })();

  // 클릭률의 분모. 조기 반환보다 위에 있어야 한다 — 훅은 분기 뒤에 둘 수 없다.
  useCardImpression("matching", cardState);
  const trackClick = (action: string) => trackCardClick("matching", cardState, action);

  /**
   * 매칭이 성사된 상대의 상세 모달용 프로필. 소개노트 전체를 읽어 오려면 id 가 있어야 한다.
   * 매칭 기간(그룹 참여 완료)과 대화 기간이 같은 모양을 쓴다.
   */
  const toProfileDetail = (c: MatchCandidateDto, i?: number) => ({
    id: c.userId,
    name: c.nickname,
    age: c.age,
    gender: formatGender(c.gender),
    location: c.location ? toLocationLabel(c.location) : "",
    bio: c.introduction ?? "",
    avatarUrl: c.profileImageUrl || getAvatarUrl(c.gender, i),
    matchCount: c.scoreBreakdown?.matchedQuestions,
    totalQuestions: c.scoreBreakdown?.totalQuestions,
  });

  const openProfileSelector = () => setProfileSelect(true);
  const closeProfileSelector = () => setProfileSelect(false);

  /**
   * 남은 시간의 목표일은 기기 요일이 아니라 **서버 기간**을 따른다.
   * 매칭 기간이면 대화가 열리는 금요일까지, 대화 기간이면 다음 퀴즈가 열리는 월요일까지.
   * 요일로 정하면 어드민 '시간 임시 조정'으로 기간을 바꿔도 카운트다운은 실제 요일 기준으로
   * 남아 화면의 기간과 어긋났다(QA 2026-09-09). 시크릿 라운드 후보는 대화 기간이라 월요일까지다.
   */
  const timeLeft = useTargetDayCountdown(isChatTime || secretRound ? 1 : 5);

  /** 시크릿 라운드 후보 카드는 정규 매칭과 구분해 "시크릿 매칭"으로 부른다(기획 12/5). */
  const cardTitle = secretRound ? "시크릿 매칭" : "이번주 매칭";

  /**
   * 그룹 매칭은 됐지만 아직 대화 기간이 아닐 때의 잠긴 버튼(그룹 방은 금 00:00 에 열린다).
   * 눌러도 아무 일이 없으면 고장난 것처럼 보인다 — 언제 열리는지 알려 준다.
   */
  const notifyChatNotOpenYet = () => {
    // 잠긴 버튼도 클릭이다. 여기가 크면 "대화를 열어 달라"는 수요가 그만큼 있다는 뜻이다.
    trackClick("locked_start_chat");
    showToast("대화는 금요일에 시작돼요!", "default");
  };

  // 그룹 참여 완료 상태: "매칭 완료" 카드
  if (groupJoined && !isChatTime && matchType === "many") {
    return (
      <>
        <Card
          title="이번주 매칭"
          alert="매칭 완료"
          alertType="positive"
          subTitle={
            <>
              만남이 이루어졌어요!<br />소개 노트를 보며 대화를 시작해 보세요.
            </>
          }
          viewCard={<GroupJoinedCard candidates={candidates} onCardClick={() => {
            trackClick("open_group_profiles");
            setProfileSelect(true);
          }} />}
          buttonSection={
            <ActionContainer>
              <ActionButton
                variant="disabled"
                onClick={notifyChatNotOpenYet}
                icon={<img src="/icons/action/lock.svg" alt="" />}
              >
                대화 시작하기
              </ActionButton>
            </ActionContainer>
          }
        />

        {profileSelect && (
          <BottomSheet
            title="프로필 선택"
            detail={
              <SelectImgDiv>
                {candidates.map((c, i) => {
                  const detail = toProfileDetail(c, i);
                  return (
                    <SelectableListItemContainer
                      key={c.userId}
                      onClick={() => { setProfileSelect(false); setSelectedProfile(detail); }}
                    >
                      <BottomSheetProfile profile={detail} />
                    </SelectableListItemContainer>
                  );
                })}
              </SelectImgDiv>
            }
            closer={() => setProfileSelect(false)}
          />
        )}

        <ProfileDetailModal
          isOpen={!!selectedProfile}
          onClose={() => setSelectedProfile(null)}
          profile={selectedProfile}
          hideCta
          showAllNotes
        />
      </>
    );
  }

  /*
   * 1:1 매칭 확정인데 대화 카드로 그리지 않은 경우의 "매칭 완료" 카드. 홈은 1:1 이 성사되면 매칭 기간에도
   * isChatTime 으로 대화 카드를 그리므로 대개 오지 않는다. 와도 방은 이미 열려 있으니 버튼을 잠그지 않는다.
   */
  if (hasAcceptedMatch && acceptedCandidate && !isChatTime) {
    const acceptedBadge = getMatchBadgeInfo(
      acceptedCandidate.scoreBreakdown?.matchedQuestions ?? 0,
      acceptedCandidate.scoreBreakdown?.totalQuestions ?? 12
    );
    return (
      <>
        <Card
          title="이번주 매칭"
          alert="매칭 완료"
          alertType="positive"
          contentBadge={acceptedBadge.badge}
          contentBadgeColor={acceptedBadge.color}
          contentDescription={acceptedBadge.description}
          subTitle={
            <>
              만남이 이루어졌어요!<br />소개 노트를 보며 대화를 시작해 보세요.
            </>
          }
          viewCard={<AcceptedMatchCard candidate={acceptedCandidate} onClick={() => {
            const profile = {
              // 매칭이 성사됐으니 소개노트 전체를 읽어 온다(id 가 있어야 상세 조회가 돈다).
              id: acceptedCandidate.userId,
              name: acceptedCandidate.nickname,
              avatarUrl: acceptedCandidate.profileImageUrl || getAvatarUrl(acceptedCandidate.gender),
              ageRange: formatAgeRange(acceptedCandidate.age),
              gender: formatGender(acceptedCandidate.gender),
              location: acceptedCandidate.location ? toLocationLabel(acceptedCandidate.location) : "",
              bio: acceptedCandidate.introduction ?? "",
            };
            trackClick("open_accepted_profile");
            setSelectedProfile(profile);
          }} />}
          buttonSection={
            <MatchingButton
              cardType="one"
              buttonState={buttonState}
              isChatTime
              onClick={() => {
                trackClick("start_chat");
                onStartChat?.();
              }}
            />
          }
        />
        <ProfileDetailModal
          isOpen={!!selectedProfile}
          onClose={() => setSelectedProfile(null)}
          profile={selectedProfile}
          hideCta
          showAllNotes
        />
      </>
    );
  }

  if (matchType === "beforematch") {
    return (
      <Card
        title={cardTitle}
        alert={!isChatTime ? "결과 확인" : undefined}
        alertType={!isChatTime ? "destructive" : undefined}
        subTitle={
          <>
            나와 같이 생각하는 사람들을 만나볼까요?<br />소개 노트를 확인하고 대화를 신청해보세요.
          </>
        }
        viewCard={<BeforeMatchCard timeLeft={timeLeft} />}
        buttonSection={
          <MatchingButton
            cardType={matchType}
            buttonState={buttonState}
            isChatTime={isChatTime}
            onClick={() => {
              trackClick("view_result");
              router.push("/matching");
            }}
          />
        }
      />
    );
  }

  if (matchType === "failmatch") {
    return <FailMatchCard isChatTime={isChatTime} />;
  }

  return (
    <>
      <Card
        title={isChatTime ? "이번주 만남" : cardTitle}
        alert={!isChatTime ? "결과 확인" : undefined}
        alertType={!isChatTime ? "destructive" : undefined}
        subTitle={
          isChatTime ? (
            <>
              우연한 선택이지만 생각보다 잘 맞을지도 몰라요.
              <br />
              상대방을 천천히 알아가 보세요.
            </>
          ) : (
            <>
              나와 같이 생각하는 사람들을 만나볼까요?
              <br />
              소개 노트를 확인하고 대화를 신청해보세요.
            </>
          )
        }
        viewCard={
          isChatTime ? (
            <ChattingView
              cardType={matchType}
              openProfileSelector={() => {
                trackClick("open_group_profiles");
                openProfileSelector();
              }}
              onProfileClick={(c) => {
                trackClick("open_matched_profile");
                setSelectedProfile(toProfileDetail(c));
              }}
              candidates={candidates}
              acceptedCandidate={acceptedCandidate}
              chatRoom={chatRoom}
            />
          ) : (
            <MatchingCandidateCard timeLeft={timeLeft} candidates={candidates} />
          )
        }
        buttonSection={
          <MatchingButton
            cardType={matchType}
            buttonState={buttonState}
            isChatTime={isChatTime}
            hasChat={!!(chatRoom && getLastMessagePreview(chatRoom))}
            isEnded={chatRoom?.isEnded ?? false}
            onClick={!isChatTime
              ? matchType === "many"
                ? () => {
                    trackClick("open_group_modal");
                    setGroupModalOpen(true);
                  }
                : () => {
                    trackClick("view_result");
                    router.push("/matching");
                  }
              : () => {
                  trackClick("start_chat");
                  onStartChat?.();
                }}
          />
        }
      />

      {profileSelect && (
        <BottomSheet
          title="프로필 선택"
          detail={
            <SelectImgDiv>
              {candidates.map((c, i) => {
                const detail = toProfileDetail(c, i);
                return (
                  <SelectableListItemContainer
                    key={c.userId}
                    onClick={() => { closeProfileSelector(); setSelectedProfile(detail); }}
                  >
                    <BottomSheetProfile profile={detail} />
                  </SelectableListItemContainer>
                );
              })}
            </SelectImgDiv>
          }
          closer={closeProfileSelector}
        />
      )}

      {group && (
        <GroupMatchingResultModal
          isOpen={groupModalOpen}
          onClose={() => setGroupModalOpen(false)}
          group={group}
          groupName={groupName}
          onDeclined={() => onGroupDeclined?.()}
          onStale={() => onGroupStale?.()}
        />
      )}

      <ProfileDetailModal
        isOpen={!!selectedProfile}
        onClose={() => setSelectedProfile(null)}
        profile={selectedProfile}
        hideCta
        showAllNotes
      />
    </>
  );
}
