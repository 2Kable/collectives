import { descriptionText, pricesText, restrictionsText } from "@/islands/EventEditor/content/text";
import { frenchDate, frenchTime } from "@/islands/EventEditor/dates";
import { eventType, requiresActivity } from "@/islands/EventEditor/rules";
import type { EditorOptions, EventDraft, SectionKey } from "@/types/eventEditor";

export const SECTION_NAMES: Record<SectionKey, string> = {
  activity: "Type et activité",
  leaders: "Encadrement",
  dates: "Dates",
  title: "Titre",
  description: "Description et documents",
  photo: "Photo",
  tags: "Labels",
  places: "Places",
  registration: "Ouverture des inscriptions",
  restrictions: "Conditions d'inscription",
  prices: "Tarifs",
  questions: "Questionnaire",
  whatsapp: "Groupe WhatsApp",
  visibility: "Visibilité et affichage",
  status: "Statut",
};

export const SECTION_ICONS: Record<SectionKey, string> = {
  activity: "pi pi-star",
  leaders: "pi pi-users",
  dates: "pi pi-calendar",
  title: "pi pi-pencil",
  description: "pi pi-file",
  photo: "pi pi-image",
  tags: "pi pi-tag",
  places: "pi pi-users",
  registration: "pi pi-clock",
  restrictions: "pi pi-lock",
  prices: "pi pi-euro",
  questions: "pi pi-question-circle",
  whatsapp: "pi pi-whatsapp",
  visibility: "pi pi-eye",
  status: "pi pi-check",
};

export const VISIBILITIES = [
  {
    value: "Licensed",
    label: "Tous licenciés",
    help: "Tous les adhérents connectés la voient.",
  },
  {
    value: "Activity",
    label: "Interne à l'activité",
    help: "Seuls les encadrants et membres liés à l'activité la voient.",
  },
  { value: "External", label: "Grand public", help: "Visible aussi sans être connecté." },
] as const;

export const STATUSES = [
  { value: "Confirmed", label: "Confirmée", help: "La sortie est en ligne." },
  { value: "Pending", label: "En attente", help: "Brouillon : les adhérents ne la voient pas." },
  { value: "Cancelled", label: "Annulée", help: "La sortie reste affichée comme annulée." },
] as const;

export const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

export function isSingleDay(draft: EventDraft): boolean {
  return !draft.end || draft.start?.slice(0, 10) === draft.end.slice(0, 10);
}

export function whenText({ start, end }: EventDraft): string {
  if (!start) {
    return "Date à choisir";
  }
  if (!end || start.slice(0, 10) === end.slice(0, 10)) {
    const until = end ? ` – ${frenchTime(end)}` : "";
    return `${frenchDate(start)}, ${frenchTime(start)}${until}`;
  }
  return `Du ${frenchDate(start)}, ${frenchTime(start)} au ${frenchDate(end)}, ${frenchTime(end)}`;
}

export function activityNames(draft: EventDraft, options: EditorOptions): string[] {
  return options.activities
    .filter((activity) => draft.activityIds.includes(activity.id))
    .map((activity) => activity.name);
}

function placesText(draft: EventDraft): string {
  const waiting = draft.numWaitingList ? ` · liste d'attente de ${draft.numWaitingList}` : "";
  const counted = draft.includeLeadersInCounts ? " · encadrants comptés" : "";
  return `${plural(draft.numSlots, "place")}, dont ${draft.numOnlineSlots} en ligne${waiting}${counted}`;
}

function registrationText(draft: EventDraft): string {
  if (!draft.numOnlineSlots && !draft.numWaitingList) {
    return "Pas d'inscription en ligne : l'encadrant inscrit les participants";
  }
  const { registrationOpen: open, registrationClose: close } = draft;
  if (!open || !close) {
    return "De 7 jours avant (7h) à la veille (18h)";
  }
  return `Du ${frenchDate(open)}, ${frenchTime(open)} au ${frenchDate(close)}, ${frenchTime(close)}`;
}

const SUMMARIES: Record<SectionKey, (draft: EventDraft, options: EditorOptions) => string> = {
  activity: (draft, options) => {
    const names = activityNames(draft, options).join(", ");
    const none = requiresActivity(draft, options) ? "activité à choisir" : "";
    return [eventType(draft, options)?.name, names || none].filter(Boolean).join(" · ");
  },
  leaders: (draft) =>
    draft.leaders
      .map((leader) => {
        const main = leader.id === draft.mainLeaderId && draft.leaders.length > 1;
        return main ? `${leader.name} (responsable)` : leader.name;
      })
      .join(", "),
  dates: whenText,
  title: (draft) => draft.title || "À compléter",
  description: (draft) => descriptionText(draft) || "Pas encore remplie",
  photo: () => "",
  tags: (draft, options) =>
    options.tags
      .filter((tag) => draft.tagIds.includes(tag.id))
      .map((tag) => tag.name)
      .join(", ") || "Aucun label",
  places: placesText,
  registration: registrationText,
  restrictions: (draft, options) =>
    restrictionsText(draft.restrictions, options) || "Ouverte à tous les adhérents",
  prices: (draft) => pricesText(draft.items) || "Gratuit",
  questions: (draft) =>
    draft.questions.length ? plural(draft.questions.length, "question") : "Aucune question",
  whatsapp: (draft) => (draft.whatsappLink ? "Lien partagé aux inscrits" : "Pas de groupe"),
  visibility: (draft) => {
    const label = VISIBILITIES.find((item) => item.value === draft.visibility)?.label;
    return draft.showAllBadges ? `${label}` : `${label} · spécialisations masquées`;
  },
  status: (draft) => STATUSES.find((item) => item.value === draft.status)?.label ?? "",
};

/** One line telling the value of a section. `hasPhoto` covers what the draft does not. */
export function summary(
  section: SectionKey,
  draft: EventDraft,
  options: EditorOptions,
  hasPhoto: boolean,
): string {
  if (section === "photo") {
    return hasPhoto ? "Une photo" : "Aucune photo";
  }
  return SUMMARIES[section](draft, options);
}
