import { frenchDate, frenchTime } from "@/islands/EventEditor/dates";
import { eventType, requiresActivity } from "@/islands/EventEditor/rules";
import { activityNames, isSingleDay, plural } from "@/islands/EventEditor/summaries";
import type { EditorOptions, EventDraft, SectionKey } from "@/types/eventEditor";
import { classNames } from "primereact/utils";

/** Sections edited from the sentence; the others have a row each. */
export const PHRASE_SECTIONS = ["activity", "title", "dates", "leaders", "places"] as const;

const joined = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} et ${words.at(-1)}`;

function words(draft: EventDraft, options: EditorOptions) {
  const activities = activityNames(draft, options).map((name) => name.toLowerCase());
  const missing = requiresActivity(draft, options) ? " : quelle activité ?" : "";
  const type = eventType(draft, options)?.name ?? "";
  const { start, end } = draft;
  let dates = "quelle date ?";
  if (start && isSingleDay(draft)) {
    const until = end ? ` à ${frenchTime(end)}` : "";
    dates = `${frenchDate(start, true)}, de ${frenchTime(start)}${until}`;
  } else if (start && end) {
    dates = `du ${frenchDate(start)} à ${frenchTime(start)} au ${frenchDate(end)} à ${frenchTime(end)}`;
  }
  const online = draft.numOnlineSlots
    ? `, dont ${draft.numOnlineSlots} en ligne`
    : ", inscrits par l'encadrant";
  return {
    activity: activities.length ? `${type} ${joined(activities)}` : `${type}${missing}`,
    title: draft.title || "quel titre ?",
    dates,
    leaders: joined(draft.leaders.map((leader) => leader.name)),
    places: `${plural(draft.numSlots, "participant")}${online}`,
  };
}

interface PhraseProps {
  draft: EventDraft;
  options: EditorOptions;
  opened: SectionKey | null;
  invalid: (section: SectionKey) => boolean;
  onToggle: (section: SectionKey) => void;
}

/** The main settings, as a sentence whose words open their fields. */
export function Phrase({ draft, options, opened, invalid, onToggle }: PhraseProps) {
  const text = words(draft, options);
  const word = (section: (typeof PHRASE_SECTIONS)[number]) => (
    <button
      type="button"
      id={`ee-open-${section}`}
      className={classNames("ee-word", {
        "is-on": opened === section,
        "is-invalid": invalid(section),
      })}
      aria-expanded={opened === section}
      onClick={() => onToggle(section)}
    >
      {text[section]}
    </button>
  );
  return (
    <p className="ee-phrase">
      {word("activity")} intitulée {word("title")}, {word("dates")}, encadrée par {word("leaders")},
      pour {word("places")}.
    </p>
  );
}
