export type SectionKey =
  | "activity"
  | "leaders"
  | "dates"
  | "title"
  | "description"
  | "photo"
  | "tags"
  | "places"
  | "registration"
  | "restrictions"
  | "prices"
  | "questions"
  | "whatsapp"
  | "visibility"
  | "status";

/** Local time without zone, "2027-01-16T08:00". */
export type LocalDateTime = string;
/** "2027-01-16" */
export type LocalDate = string;

export type Condition =
  | {
      kind: "event";
      invert: boolean;
      eventId: number;
      eventTitle: string;
      isLeader: boolean | null;
    }
  | { kind: "role"; invert: boolean; roleId: number | null; activityId: number | null }
  | {
      kind: "badge";
      invert: boolean;
      badgeId: number | null;
      activityId: number | null;
      level: number | null;
    }
  | { kind: "license"; invert: boolean; categories: string[] }
  | { kind: "seniority"; invert: boolean; maxSeniority: number };

export interface Leader {
  id: number;
  name: string;
  avatarUrl: string;
  activityIds: number[] | "all";
}
export interface Price {
  id: number | null;
  title: string;
  amount: string;
  startDate: LocalDate | null;
  endDate: LocalDate | null;
  maxUses: number | null;
  enabled: boolean;
  restrictions: Condition[];
  useCount: number;
}
export interface PaymentItem {
  id: number | null;
  title: string;
  prices: Price[];
}
export type QuestionType = "SingleChoice" | "MultipleChoices" | "Numeric" | "Text" | "YesNo";
export interface Question {
  id: number | null;
  title: string;
  description: string;
  type: QuestionType;
  choices: string[];
  required: boolean;
  enabled: boolean;
  answerCount: number;
}
export interface GuidedDescription {
  values: Record<string, string>;
}

/** What the user edits; `EventDraft` is also what is sent back (JSON). */
export interface EventDraft {
  eventTypeId: number;
  multiActivities: boolean;
  activityIds: number[];
  leaders: Leader[];
  mainLeaderId: number;
  title: string;
  status: "Confirmed" | "Pending" | "Cancelled";
  visibility: "Licensed" | "Activity" | "External";
  numSlots: number;
  numOnlineSlots: number;
  numWaitingList: number;
  includeLeadersInCounts: boolean;
  start: LocalDateTime | null;
  end: LocalDateTime | null;
  registrationOpen: LocalDateTime | null;
  registrationClose: LocalDateTime | null;
  restrictions: Condition[];
  /** Markdown, always the text to save. */
  description: string;
  /** Values of the guided fields; null when the text does not follow the club's template. */
  guided: GuidedDescription | null;
  tagIds: number[];
  showAllBadges: boolean;
  removePhoto: boolean;
  items: PaymentItem[];
  questions: Question[];
  whatsappLink: string;
}
export interface Option {
  id: number;
  name: string;
}
export interface TypeOption extends Option {
  iconUrl: string;
  requiresActivity: boolean;
  licenseTypes: string[];
}
export interface IconOption extends Option {
  iconUrl: string;
}
export interface GuidedField {
  key: string;
  label: string;
  suffix: string;
  multiline: boolean;
}

export interface EditorOptions {
  types: TypeOption[];
  activities: IconOption[];
  tags: IconOption[];
  maxTags: number;
  roles: Option[];
  /** `levels[activityId ?? ""]` lists the levels of the badge for this activity. */
  badges: (Option & {
    hasLevel: boolean;
    /** The server refuses a condition on this badge without a level. */
    requiresLevel: boolean;
    levels: Record<string, Option[]>;
  })[];
  licenses: { code: string; name: string }[];
  guidedFields: GuidedField[];
  /** Description template: text with a `{key}` for each guided field. Empty `guidedFields`: free text only. */
  template: string;
  paymentsEnabled: boolean;
  whatsappEnabled: boolean;
  maxPrice: number;
  maxDocuments: number;
  documentExtensions: string[];
  maxDocumentBytes: number;
  /** A moderator skips the checks on leaders and may use every type and activity. */
  isModerator: boolean;
}
export interface PastEvent {
  id: number;
  title: string;
  start: LocalDateTime;
  activityIconUrl: string | null;
  activityName: string | null;
  duplicateUrl: string;
}
export interface UploadedDocument {
  name: string;
  url: string;
  isImage: boolean;
  deleteUrl: string;
}

export interface EventEditorProps {
  mode: "new" | "duplicate" | "edit";
  eventId: number | null;
  draft: EventDraft;
  options: EditorOptions;
  photoUrl: string | null;
  /** duplicate: the source event; its photo is copied unless replaced or removed. */
  source: { id: number; title: string; start: LocalDateTime; end: LocalDateTime } | null;
  pastEvents: PastEvent[]; // mode "new" only
  registeredCount: number;
  hasPayments: boolean;
  /** WhatsApp helper texts, only for a saved event. */
  whatsappHelp: { groupName: string; groupDescription: string } | null;
  editSessionId: string;
  urls: {
    save: string;
    create: string;
    leaderSearch: string;
    eventSearch: string;
    eventContent: string; // eventContent contains "{id}"
    documents: string;
    upload: string;
    activityDocuments: string | null;
    duplicate: string | null;
    cancel: string;
  };
}
