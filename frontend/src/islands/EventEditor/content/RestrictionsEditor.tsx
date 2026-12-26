/** Conditions to register, for an event or a price. */
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Notice } from "@/components/ui/Notice";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Select } from "@/components/ui/Select";
import type { Condition, EditorOptions, EventDraft } from "@/types/eventEditor";
import { useId, useState } from "react";
import { EventSearch, Pill, useFocusRequest } from "./common";
import { searchActivityIds } from "./searchActivities";
import { badgeLevels, requirementText } from "./text";

type Kind = Condition["kind"];

const KINDS: { kind: Kind; add: string; title: string; single?: boolean }[] = [
  { kind: "badge", add: "Badge ou niveau", title: "Badge ou niveau" },
  { kind: "role", add: "Rôle au club", title: "Rôle au club" },
  { kind: "event", add: "Participation à une sortie", title: "Participation à une sortie" },
  { kind: "license", add: "Type de licence", title: "Type de licence", single: true },
  { kind: "seniority", add: "Ancienneté", title: "Ancienneté de licence", single: true },
];

const RULES: Record<Kind, [string, string]> = {
  badge: ["Avec ce badge", "Sans ce badge"],
  role: ["Avec ce rôle", "Sans ce rôle"],
  event: ["A participé", "N’a pas participé"],
  license: ["Autoriser ces licences", "Refuser ces licences"],
  seniority: ["Autoriser uniquement", "Refuser"],
};

const PARTICIPATION = [
  { value: "both", label: "Participant ou encadrant", isLeader: null },
  { value: "participant", label: "Participant", isLeader: false },
  { value: "leader", label: "Encadrant", isLeader: true },
];

const SENIORITY_HELP =
  "Nombre de saisons écoulées depuis la première licence au club, par rapport à la saison de la sortie. 1 : les 12 derniers mois ; 0 : les nouveaux de la saison. Seuls les comptes synchronisés avec l'extranet FFCAM sont concernés.";

function choicesOf(list: { id: number; name: string }[], empty?: string) {
  const options = list.map((item) => ({ value: String(item.id), label: item.name }));
  return empty ? [{ value: "", label: empty }, ...options] : options;
}

const idOrNull = (value: string) => (value ? Number(value) : null);

interface ConditionProps {
  condition: Condition;
  options: EditorOptions;
  onChange: (condition: Condition) => void;
}

function ConditionFields({ condition, options, onChange }: ConditionProps) {
  const id = useId();
  const select = (
    name: string,
    label: string,
    choices: { value: string; label: string }[],
    value: string,
    change: (value: string) => void,
  ) => (
    <Field id={`${id}-${name}`} label={label}>
      <Select options={choices} value={value} onChange={change} />
    </Field>
  );
  const activity = (current: Extract<Condition, { kind: "role" | "badge" }>) =>
    select(
      "activity",
      "Activité",
      choicesOf(options.activities, "Toutes activités"),
      String(current.activityId ?? ""),
      (value) =>
        onChange(
          current.kind === "badge"
            ? { ...current, activityId: idOrNull(value), level: null }
            : { ...current, activityId: idOrNull(value) },
        ),
    );
  const rule = select(
    "rule",
    "Règle",
    RULES[condition.kind].map((label, i) => ({ value: String(i), label })),
    condition.invert ? "1" : "0",
    (value) => onChange({ ...condition, invert: value === "1" }),
  );

  switch (condition.kind) {
    case "badge": {
      const levels = badgeLevels(condition.badgeId, condition.activityId, options);
      const badge = options.badges.find((item) => item.id === condition.badgeId);
      const noLevel = badge?.requiresLevel ? "Niveau à préciser" : "Tous les niveaux";
      return (
        <div className="ec-grid">
          {rule}
          {select(
            "badge",
            "Badge",
            choicesOf(options.badges, "N’importe quel badge"),
            String(condition.badgeId ?? ""),
            (value) => onChange({ ...condition, badgeId: idOrNull(value), level: null }),
          )}
          {activity(condition)}
          {levels.length > 0 &&
            select(
              "level",
              "Niveau",
              choicesOf(levels, noLevel),
              String(condition.level ?? ""),
              (value) => onChange({ ...condition, level: idOrNull(value) }),
            )}
        </div>
      );
    }
    case "role":
      return (
        <div className="ec-grid">
          {rule}
          {select(
            "role",
            "Rôle",
            choicesOf(options.roles, "N’importe quel rôle"),
            String(condition.roleId ?? ""),
            (value) => onChange({ ...condition, roleId: idOrNull(value) }),
          )}
          {activity(condition)}
        </div>
      );
    case "event":
      return (
        <>
          <p>
            Sortie : <strong>{condition.eventTitle}</strong>
          </p>
          <div className="ec-grid">
            {rule}
            {select(
              "as",
              "En tant que",
              PARTICIPATION,
              PARTICIPATION.find((p) => p.isLeader === condition.isLeader)?.value ?? "both",
              (value) =>
                onChange({
                  ...condition,
                  isLeader: PARTICIPATION.find((p) => p.value === value)?.isLeader ?? null,
                }),
            )}
          </div>
        </>
      );
    case "license":
      return (
        <>
          <div className="ec-grid">{rule}</div>
          <fieldset className="ec-pills" aria-label="Licences">
            {options.licenses.map(({ code, name }) => {
              const pressed = condition.categories.includes(code);
              return (
                <Pill
                  key={code}
                  pressed={pressed}
                  onClick={() =>
                    onChange({
                      ...condition,
                      categories: pressed
                        ? condition.categories.filter((c) => c !== code)
                        : [...condition.categories, code],
                    })
                  }
                >
                  <b>{code}</b> {name}
                </Pill>
              );
            })}
          </fieldset>
        </>
      );
    case "seniority":
      return (
        <div className="ec-grid">
          {rule}
          <Field id={`${id}-max`} label="Ancienneté maximale (saisons)" help={SENIORITY_HELP}>
            <NumberStepper
              value={condition.maxSeniority}
              onChange={(maxSeniority) => onChange({ ...condition, maxSeniority })}
            />
          </Field>
        </div>
      );
  }
}

interface RestrictionsEditorProps {
  conditions: Condition[];
  onChange: (conditions: Condition[]) => void;
  options: EditorOptions;
  eventSearchUrl: string;
  /** The edited event, which cannot be one of its own conditions. */
  eventId: number | null;
  /** Gives the activity proposed for a new condition, and orders the event search. */
  draft: EventDraft;
  forPrice?: boolean;
}

export function RestrictionsEditor({
  conditions,
  onChange,
  options,
  eventSearchUrl,
  eventId,
  draft,
  forPrice,
}: RestrictionsEditorProps) {
  const id = useId();
  const focus = useFocusRequest();
  const [searching, setSearching] = useState(false);

  const add = (condition: Condition) => {
    focus(`${id}-condition-${conditions.length}`);
    onChange([...conditions, condition]);
    setSearching(false);
  };

  const create = (kind: Kind) => {
    const base = { invert: false };
    if (kind === "event") {
      setSearching(!searching);
    } else if (kind === "badge") {
      add({
        ...base,
        kind,
        badgeId: options.badges[0].id,
        activityId: draft.activityIds[0] ?? null,
        level: null,
      });
    } else if (kind === "role") {
      add({ ...base, kind, roleId: options.roles[0].id, activityId: null });
    } else if (kind === "license") {
      add({ ...base, kind, categories: [] });
    } else {
      add({ ...base, kind, maxSeniority: 1 });
    }
  };

  const available = KINDS.filter(
    ({ kind, single }) =>
      !(single && conditions.some((c) => c.kind === kind)) &&
      !(kind === "badge" && options.badges.length === 0) &&
      !(kind === "role" && options.roles.length === 0),
  );

  return (
    <div className="ec-stack">
      {conditions.length > 0 ? (
        <Notice icon={<i className="pi pi-lock" />} live="status">
          Pour {forPrice ? "ce tarif" : "s'inscrire"}, il faut :{" "}
          <strong>{requirementText(conditions, options)}</strong>.
        </Notice>
      ) : (
        <p className="ec-help">
          {forPrice ? "Tarif ouvert à tous." : "Tous les adhérents peuvent s’inscrire."}
        </p>
      )}
      {conditions.map((condition, i) => {
        const { title } = KINDS.find((k) => k.kind === condition.kind) as (typeof KINDS)[number];
        return (
          <fieldset
            // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no id, fields are controlled
            key={i}
            id={`${id}-condition-${i}`}
            tabIndex={-1}
            className="ec-box ec-stack"
            aria-label={title}
          >
            <div className="ec-head">
              <strong>{title}</strong>
              <IconButton
                icon="pi pi-times"
                label={`Retirer la condition : ${title}`}
                onClick={() => {
                  focus(`${id}-add`);
                  onChange(conditions.filter((_, n) => n !== i));
                }}
              />
            </div>
            <ConditionFields
              condition={condition}
              options={options}
              onChange={(next) => onChange(conditions.map((c, n) => (n === i ? next : c)))}
            />
          </fieldset>
        );
      })}
      <fieldset id={`${id}-add`} tabIndex={-1} className="ec-group">
        <legend>
          {conditions.length ? "Ajouter une autre condition" : "Ajouter une condition"}
        </legend>
        <div className="ec-pills">
          {available.map(({ kind, add: label }) => (
            <Pill key={kind} onClick={() => create(kind)}>
              <span className="pi pi-plus" aria-hidden="true" />
              {label}
            </Pill>
          ))}
        </div>
      </fieldset>
      {searching && (
        <EventSearch
          url={eventSearchUrl}
          excludedId={eventId}
          activityIds={searchActivityIds(draft)}
          label="Sortie à laquelle il faut avoir participé ou non"
          onPick={(event) =>
            add({
              kind: "event",
              invert: false,
              eventId: event.id,
              eventTitle: event.title,
              isLeader: false,
            })
          }
        />
      )}
    </div>
  );
}
