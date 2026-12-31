"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IntroNoteContainer } from "@/features/profile/containers/IntroNoteContainer";
import type { IntroNoteState } from "@/features/profile";
import { useStaticRouteParam } from "@/shared/lib/staticRouteParam";

function ProfileContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const userId = useStaticRouteParam("profile", "id");
    const quizSetId = searchParams.get("quizSetId") ?? undefined;
    const matchRequestId = searchParams.get("matchRequestId") ?? undefined;
    const rawState = searchParams.get("state");
    const initialState: IntroNoteState =
        rawState === "after_acceptance" ||
        rawState === "completed" ||
        rawState === "rejected" ||
        rawState === "chat_started"
            ? rawState
            : "before_request";

    return (
        <IntroNoteContainer
            key={userId}
            userId={userId}
            quizSetId={quizSetId}
            matchRequestId={matchRequestId}
            initialState={initialState}
            onBack={() => router.back()}
        />
    );
}

export function ProfilePageClient() {
    return (
        <Suspense>
            <ProfileContent />
        </Suspense>
    );
}
