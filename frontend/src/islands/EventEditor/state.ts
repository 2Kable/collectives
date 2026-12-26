import { addDays, daysBetween, timeOf } from "@/islands/EventEditor/dates";
import type { EventDraft, EventEditorProps, LocalDateTime, SectionKey } from "@/types/eventEditor";

export const DEFAULT_START_TIME = "08:00";
export const DEFAULT_END_TIME = "17:00";
const OPENING_DAYS_BEFORE = 7;
const OPENING_TIME = "07:00";
const CLOSING_DAYS_BEFORE = 1;
const CLOSING_TIME = "18:00";

/** Fields of the draft edited by each section. */
export const SECTION_FIELDS: Record<SectionKey, (keyof EventDraft)[]> = {
  activity: ["eventTypeId", "multiActivities", "activityIds"],
  leaders: ["leaders", "mainLeaderId"],
  dates: ["start", "end"],
  title: ["title"],
  description: ["description", "guided"],
  photo: ["removePhoto"],
  tags: ["tagIds"],
  places: ["numSlots", "numOnlineSlots", "numWaitingList", "includeLeadersInCounts"],
  registration: ["registrationOpen", "registrationClose"],
  restrictions: ["restrictions"],
  prices: ["items"],
  questions: ["questions"],
  whatsapp: ["whatsappLink"],
  visibility: ["visibility", "showAllBadges"],
  status: ["status"],
};

export interface EditorState {
  mode: EventEditorProps["mode"];
  draft: EventDraft;
  /** What the changes are compared with: the source or the saved event. */
  baseline: EventDraft;
  photo: File | null;
  /** The user set the registration dates: the start date no longer moves them. */
  registrationTouched: boolean;
  /** Last start chosen, to keep the duration while a date is being retyped. */
  lastStart: LocalDateTime | null;
  /** Copied event, whose length and times a first start date gets (duplication only). */
  source: EventEditorProps["source"];
  /** Start date the price dates currently follow (duplication only). */
  priceReference: LocalDateTime | null;
}

export type EditorAction =
  | { type: "patch"; patch: Partial<EventDraft> }
  | { type: "start"; start: LocalDateTime | null }
  | { type: "registration"; patch: Partial<EventDraft> }
  | { type: "photo"; photo: File | null; remove: boolean }
  | { type: "undo"; section: SectionKey };

export function initialState(props: EventEditorProps): EditorState {
  return {
    mode: props.mode,
    draft: props.draft,
    baseline: props.draft,
    photo: null,
    registrationTouched: props.mode === "edit",
    lastStart: props.draft.start,
    source: props.source,
    priceReference: props.source?.start ?? null,
  };
}

function registrationDates(start: LocalDateTime) {
  return {
    registrationOpen: `${addDays(start, -OPENING_DAYS_BEFORE)}T${OPENING_TIME}`,
    registrationClose: `${addDays(start, -CLOSING_DAYS_BEFORE)}T${CLOSING_TIME}`,
  };
}

function shiftPrices(draft: EventDraft, days: number): EventDraft {
  const shift = (date: string | null) => (date ? addDays(date, days) : date);
  const items = draft.items.map((item) => ({
    ...item,
    prices: item.prices.map((price) => ({
      ...price,
      startDate: shift(price.startDate),
      endDate: shift(price.endDate),
    })),
  }));
  return { ...draft, items };
}

/** Sets the start date, and moves what follows it. */
function changeStart(state: EditorState, start: LocalDateTime | null): EditorState {
  const { draft, mode } = state;
  if (!start) {
    return { ...state, draft: { ...draft, start } };
  }
  // The duration in days and the end time are kept, or taken from the copied event
  const previous = draft.start ?? state.lastStart;
  const kept = previous && draft.end ? { start: previous, end: draft.end } : state.source;
  const days = kept ? Math.max(0, daysBetween(kept.start, kept.end)) : 0;
  const end = kept?.end ?? draft.end;
  const endTime = end ? timeOf(end) : DEFAULT_END_TIME;
  let next: EventDraft = { ...draft, start, end: `${addDays(start, days)}T${endTime}` };
  if (!state.registrationTouched) {
    next = { ...next, ...registrationDates(start) };
  }
  if (mode !== "duplicate" || !state.priceReference) {
    return { ...state, draft: next, lastStart: start };
  }
  const offset = daysBetween(state.priceReference, start);
  return {
    ...state,
    draft: shiftPrices(next, offset),
    // The shift is not a change made by the user
    baseline: shiftPrices(state.baseline, offset),
    priceReference: start,
    lastStart: start,
  };
}

function undo(state: EditorState, section: SectionKey): EditorState {
  const restored = Object.fromEntries(
    SECTION_FIELDS[section].map((field) => [field, state.baseline[field]]),
  );
  let draft: EventDraft = { ...state.draft, ...restored };
  let { registrationTouched, photo } = state;
  if (section === "registration") {
    registrationTouched = state.mode === "edit";
    if (!registrationTouched && draft.start) {
      draft = { ...draft, ...registrationDates(draft.start) };
    }
  }
  if (section === "dates" && !registrationTouched) {
    const { registrationOpen, registrationClose } = state.baseline;
    const dates = draft.start
      ? registrationDates(draft.start)
      : { registrationOpen, registrationClose };
    draft = { ...draft, ...dates };
  }
  if (section === "photo") {
    photo = null;
  }
  // Restored dates forget the chosen ones
  const lastStart = section === "dates" ? draft.start : state.lastStart;
  return { ...state, draft, registrationTouched, photo, lastStart };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "patch":
      return { ...state, draft: { ...state.draft, ...action.patch } };
    case "start":
      return changeStart(state, action.start);
    case "registration":
      return {
        ...state,
        registrationTouched: true,
        draft: { ...state.draft, ...action.patch },
      };
    case "photo":
      return {
        ...state,
        photo: action.photo,
        draft: { ...state.draft, removePhoto: action.remove },
      };
    case "undo":
      return undo(state, action.section);
  }
}

/** Sections that differ from the baseline, in the order of SECTION_FIELDS. */
export function changedSections(state: EditorState): SectionKey[] {
  const sections = Object.keys(SECTION_FIELDS) as SectionKey[];
  return sections.filter((section) => {
    // Registration dates computed from the start date are not a choice
    if (section === "registration" && !state.registrationTouched) {
      return false;
    }
    if (section === "photo" && state.photo) {
      return true;
    }
    return SECTION_FIELDS[section].some(
      (field) => JSON.stringify(state.draft[field]) !== JSON.stringify(state.baseline[field]),
    );
  });
}
