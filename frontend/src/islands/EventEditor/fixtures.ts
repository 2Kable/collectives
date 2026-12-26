import type { EventDraft, EventEditorProps, Leader } from "@/types/eventEditor";

export const SKI = 1;
export const CLIMBING = 2;
export const COLLECTIVE = 1;
export const EVENING = 2;

export function leader(
  id: number,
  activityIds: Leader["activityIds"],
  name = "Aurélie P.",
): Leader {
  return { id, name, avatarUrl: `/avatar/${id}`, activityIds };
}

export function draft(patch: Partial<EventDraft> = {}): EventDraft {
  return {
    eventTypeId: COLLECTIVE,
    multiActivities: false,
    activityIds: [SKI],
    leaders: [leader(1, [SKI, CLIMBING])],
    mainLeaderId: 1,
    title: "Pointe Percée",
    status: "Confirmed",
    visibility: "Licensed",
    numSlots: 10,
    numOnlineSlots: 6,
    numWaitingList: 0,
    includeLeadersInCounts: false,
    start: "2027-01-16T08:00",
    end: "2027-01-16T17:00",
    registrationOpen: "2027-01-09T07:00",
    registrationClose: "2027-01-15T18:00",
    restrictions: [],
    description: "",
    guided: null,
    tagIds: [],
    showAllBadges: true,
    removePhoto: false,
    items: [],
    questions: [],
    whatsappLink: "",
    ...patch,
  };
}

export function props(patch: Partial<EventEditorProps> = {}): EventEditorProps {
  const icon = (id: number, name: string) => ({ id, name, iconUrl: `/icon/${name}.svg` });
  return {
    mode: "edit",
    eventId: 12,
    draft: draft(),
    options: {
      types: [
        { ...icon(COLLECTIVE, "Collective"), requiresActivity: true, licenseTypes: [] },
        { ...icon(EVENING, "Soirée"), requiresActivity: false, licenseTypes: [] },
      ],
      activities: [icon(SKI, "Ski de randonnée"), icon(CLIMBING, "Escalade")],
      tags: [icon(1, "Mobilité douce")],
      maxTags: 3,
      roles: [],
      badges: [],
      licenses: [],
      guidedFields: [],
      template: "",
      paymentsEnabled: true,
      whatsappEnabled: true,
      maxPrice: 1000,
      maxDocuments: 5,
      documentExtensions: ["pdf"],
      maxDocumentBytes: 5_000_000,
      isModerator: false,
    },
    photoUrl: null,
    source: null,
    pastEvents: [],
    registeredCount: 4,
    hasPayments: false,
    whatsappHelp: null,
    editSessionId: "session",
    urls: {
      save: "/collectives/12/edit",
      leaderSearch: "/api/leaders",
      eventSearch: "/api/events",
      eventContent: "/api/events/{id}",
      documents: "/api/documents",
      upload: "/api/upload",
      activityDocuments: null,
      duplicate: "/collectives/12/duplicate",
      cancel: "/collectives/12",
      create: "/collectives/add",
    },
    ...patch,
  };
}
