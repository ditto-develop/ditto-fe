"use client";

import { OneOnOneRatingContainer } from "@/features/rating/containers/OneOnOneRatingContainer";
import { useStaticRouteParam } from "@/shared/lib/staticRouteParam";

export function RatePageClient() {
  const roomId = useStaticRouteParam("one-on-one", "roomId");

  return <OneOnOneRatingContainer key={roomId} roomId={roomId} />;
}
