import type {
  EditorOptions,
  EventDraft,
  IconOption,
  SectionKey,
  TypeOption,
} from "@/types/eventEditor";

export interface EditorError {
  section: SectionKey;
  message: string;
  /** Something not filled yet: only told once the user tries to go on or save. */
  missing?: boolean;
}

/** Leaves out the sections the club has switched off. */
export function shownSections(options: EditorOptions, sections: SectionKey[]): SectionKey[] {
  const hidden: SectionKey[] = [];
  if (!options.paymentsEnabled) {
    hidden.push("prices");
  }
  if (!options.whatsappEnabled) {
    hidden.push("whatsapp");
  }
  return sections.filter((section) => !hidden.includes(section));
}

export function eventType(draft: EventDraft, options: EditorOptions): TypeOption | undefined {
  return options.types.find((type) => type.id === draft.eventTypeId);
}

export function requiresActivity(draft: EventDraft, options: EditorOptions): boolean {
  return Boolean(eventType(draft, options)?.requiresActivity);
}

/** A type without activity requirement always allows several activities. */
export function isMultiActivity(draft: EventDraft, options: EditorOptions): boolean {
  return draft.multiActivities || !requiresActivity(draft, options);
}

const canLead = (activityIds: number[] | "all", activityId: number) =>
  activityIds === "all" || activityIds.includes(activityId);

/**
 * Activities the leaders may organize: with one activity, all of them must be
 * able to lead it; with several, at least one of them for each. Those already
 * on the `saved` event stay allowed, as on the server.
 */
export function allowedActivities(
  draft: EventDraft,
  options: EditorOptions,
  saved?: EventDraft,
): IconOption[] {
  if (options.isModerator) {
    return options.activities;
  }
  const multi = isMultiActivity(draft, options);
  return options.activities.filter(({ id }) => {
    if (saved?.activityIds.includes(id)) {
      return true;
    }
    const leads = (leader: EventDraft["leaders"][number]) => canLead(leader.activityIds, id);
    return multi ? draft.leaders.some(leads) : draft.leaders.every(leads);
  });
}

/** Types these leaders may choose. The current one is always kept. */
export function allowedTypes(
  draft: EventDraft,
  options: EditorOptions,
  currentTypeId: number,
): TypeOption[] {
  const allLead = draft.leaders.every(
    (leader) => leader.activityIds === "all" || leader.activityIds.length > 0,
  );
  if (options.isModerator || allLead) {
    return options.types;
  }
  return options.types.filter((type) => !type.requiresActivity || type.id === currentTypeId);
}

/** The server only checks a saved event again if it gets an activity or other leaders. */
function needsLeaderCheck(draft: EventDraft, saved?: EventDraft): boolean {
  if (!saved) {
    return true;
  }
  const ids = new Set(draft.leaders.map((leader) => leader.id));
  const sameLeaders =
    ids.size === saved.leaders.length && saved.leaders.every((leader) => ids.has(leader.id));
  return !sameLeaders || draft.activityIds.some((id) => !saved.activityIds.includes(id));
}

function leaderErrors(draft: EventDraft, options: EditorOptions, saved?: EventDraft): string[] {
  if (options.isModerator || !needsLeaderCheck(draft, saved)) {
    return [];
  }
  const activities = options.activities.filter(({ id }) => draft.activityIds.includes(id));
  if (isMultiActivity(draft, options)) {
    return activities
      .filter(({ id }) => !draft.leaders.some((leader) => canLead(leader.activityIds, id)))
      .map(({ name }) => `Aucun encadrant ne peut encadrer : ${name.toLowerCase()}.`);
  }
  return draft.leaders.flatMap((leader) =>
    activities
      .filter(({ id }) => !canLead(leader.activityIds, id))
      .map(({ name }) => `${leader.name} ne peut pas encadrer : ${name.toLowerCase()}.`),
  );
}

function registrationErrors(draft: EventDraft): EditorError[] {
  const { start, registrationOpen: open, registrationClose: close } = draft;
  if (!(draft.numOnlineSlots || draft.numWaitingList) || !start) {
    return [];
  }
  const error = (message: string) => ({ section: "registration" as const, message });
  if (!open || !close) {
    return [error("Indiquez l'ouverture et la fermeture des inscriptions.")];
  }
  const errors: EditorError[] = [];
  if (open >= close) {
    errors.push(error("L'ouverture doit être avant la fermeture."));
  }
  if (close >= start) {
    errors.push(error("Les inscriptions doivent fermer avant le début de la sortie."));
  }
  return errors;
}

/**
 * Checks of the sections that are not in `content/`.
 *
 * @param saved The event being edited, absent for a new or copied one.
 */
export function shellErrors(
  draft: EventDraft,
  options: EditorOptions,
  saved?: EventDraft,
): EditorError[] {
  const errors: EditorError[] = [];
  const add = (section: SectionKey, message: string, missing = false) =>
    errors.push({ section, message, missing });

  if (requiresActivity(draft, options) && draft.activityIds.length === 0) {
    const type = eventType(draft, options)?.name;
    add("activity", `Choisissez une activité : le type « ${type} » en demande une.`, true);
  }
  for (const message of leaderErrors(draft, options, saved)) {
    add("leaders", message);
  }
  if (!draft.title.trim()) {
    add("title", "Donnez un titre à la sortie.", true);
  }
  if (!draft.start) {
    add("dates", "Choisissez la date de la sortie.", true);
  } else if (draft.end && draft.end < draft.start) {
    add("dates", "La fin doit être après le début.");
  }
  if (draft.numOnlineSlots > draft.numSlots) {
    add(
      "places",
      `${draft.numOnlineSlots} places en ligne pour ${draft.numSlots} places au total : réduisez les places en ligne.`,
    );
  }
  return [...errors, ...registrationErrors(draft)];
}
