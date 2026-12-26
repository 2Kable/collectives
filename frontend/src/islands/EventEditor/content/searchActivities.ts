import type { EventDraft } from "@/types/eventEditor";

/**
 * Activities whose events the search lists first, as the former form chose them:
 * none with several activities, the chosen one, or else those that every leader
 * can lead (none if a leader can lead them all).
 */
export function searchActivityIds({ multiActivities, activityIds, leaders }: EventDraft): number[] {
  if (multiActivities) {
    return [];
  }
  if (activityIds.length > 0) {
    return activityIds;
  }
  const lists = leaders.map((leader) => leader.activityIds);
  if (lists.length === 0 || !lists.every((list) => list !== "all")) {
    return [];
  }
  const [first, ...others] = lists as number[][];
  return first.filter((id) => others.every((list) => list.includes(id)));
}
