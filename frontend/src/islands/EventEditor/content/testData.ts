/** Sample data of the tests. */
import type { EditorOptions, EventDraft, EventEditorProps, Price } from "@/types/eventEditor";

export const TEMPLATE = [
  "{observations}",
  "",
  "Secteur : {secteur}",
  "Altitude max. : {altitude}m",
  "",
  "Matériel requis : {field_5}",
].join("\n");

export const OPTIONS: EditorOptions = {
  types: [
    { id: 1, name: "Jeunes", iconUrl: "", requiresActivity: true, licenseTypes: ["J1", "J2"] },
  ],
  activities: [{ id: 3, name: "Ski", iconUrl: "" }],
  tags: [],
  maxTags: 3,
  roles: [{ id: 2, name: "Encadrant" }],
  badges: [
    {
      id: 4,
      name: "Niveau",
      hasLevel: true,
      requiresLevel: true,
      levels: { "3": [{ id: 7, name: "Rouge" }] },
    },
  ],
  licenses: [
    { code: "J1", name: "Jeune" },
    { code: "T1", name: "Titulaire" },
  ],
  guidedFields: [
    { key: "observations", label: "Présentation", suffix: "", multiline: true },
    { key: "secteur", label: "Secteur", suffix: "", multiline: false },
    { key: "altitude", label: "Altitude max.", suffix: "m", multiline: false },
    { key: "field_5", label: "Matériel requis", suffix: "", multiline: true },
  ],
  template: TEMPLATE,
  paymentsEnabled: true,
  whatsappEnabled: true,
  maxPrice: 100,
  maxDocuments: 2,
  documentExtensions: ["pdf", "gpx"],
  maxDocumentBytes: 1000,
  isModerator: false,
};

export const DRAFT: EventDraft = {
  eventTypeId: 1,
  multiActivities: false,
  activityIds: [3],
  leaders: [],
  mainLeaderId: 1,
  title: "Sortie",
  status: "Confirmed",
  visibility: "Licensed",
  numSlots: 8,
  numOnlineSlots: 0,
  numWaitingList: 0,
  includeLeadersInCounts: false,
  start: "2027-01-16T08:00",
  end: "2027-01-16T17:00",
  registrationOpen: null,
  registrationClose: null,
  restrictions: [],
  description: "",
  guided: null,
  tagIds: [],
  showAllBadges: true,
  removePhoto: false,
  items: [],
  questions: [],
  whatsappLink: "",
};

export const PROPS: EventEditorProps = {
  mode: "new",
  eventId: null,
  draft: DRAFT,
  options: OPTIONS,
  photoUrl: null,
  source: null,
  pastEvents: [],
  registeredCount: 0,
  hasPayments: false,
  whatsappHelp: null,
  editSessionId: "session",
  urls: {
    save: "/save",
    create: "/collectives/add",
    leaderSearch: "/leaders",
    eventSearch: "/events",
    eventContent: "/events/{id}",
    documents: "/documents",
    upload: "/upload",
    activityDocuments: null,
    duplicate: null,
    cancel: "/",
  },
};

export function price(patch: Partial<Price> = {}): Price {
  return {
    id: null,
    title: "Adulte",
    amount: "10",
    startDate: null,
    endDate: null,
    maxUses: null,
    enabled: true,
    restrictions: [],
    useCount: 0,
    ...patch,
  };
}
