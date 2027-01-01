import type { GetMatchingStatusResponse, MatchCandidateDto } from "@/features/matching/api/matchingApi";
import { getMyMemberId } from "@/shared/lib/auth";

// 5010을 받은 직후에도 서버가 같은 후보를 돌려줄 수 있다. 계정·퀴즈셋별로 현재 탭에서만 기억한다.
const conflicts = new Map<string, Set<string>>();

function conflictKey(quizSetId: string) {
    const memberId = getMyMemberId();
    return memberId === null ? null : `${memberId}:${quizSetId}`;
}

export function rememberMatchedCounterpart(quizSetId: string, userId: string) {
    const key = conflictKey(quizSetId);
    if (key === null) return;
    const ids = conflicts.get(key) ?? new Set<string>();
    ids.add(userId);
    conflicts.set(key, ids);
}

export function availableCandidates(
    quizSetId: string,
    candidates: MatchCandidateDto[],
    status: GetMatchingStatusResponse | null,
): MatchCandidateDto[] {
    const key = conflictKey(quizSetId);
    const unavailable = new Set(key === null ? undefined : conflicts.get(key));
    // 내가 성사됐을 때 취소된 신청만으로는 상대방의 성사 여부를 알 수 없다.
    if (status && !status.hasAcceptedMatch) {
        for (const request of status.sentRequests) {
            if (request.status === "CANCELLED") unavailable.add(request.toUserId);
        }
        for (const request of status.receivedRequests) {
            if (request.status === "CANCELLED") unavailable.add(request.fromUserId);
        }
    }
    return candidates.filter(({ userId }) => userId === status?.acceptedMatchUserId || !unavailable.has(userId));
}
