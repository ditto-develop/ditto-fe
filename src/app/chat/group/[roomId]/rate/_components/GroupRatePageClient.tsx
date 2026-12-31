"use client";

import { GroupRatingContainer } from "@/features/rating/containers/GroupRatingContainer";
import { useStaticRouteParam } from "@/shared/lib/staticRouteParam";

export function GroupRatePageClient() {
  const roomId = useStaticRouteParam("group", "roomId");

  return <GroupRatingContainer key={roomId} roomId={roomId} />;
}
