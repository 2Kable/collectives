/** One-line summaries of the content sections. */
import type { Condition, EditorOptions, EventDraft, PaymentItem } from "@/types/eventEditor";
import { priceText } from "./amount";

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function seasons(count: number): string {
  return `${count} saison${count > 1 ? "s" : ""}`;
}

/** A null id stands for any role or any badge. */
function nameOf(list: { id: number; name: string }[], id: number | null, any = "?"): string {
  return id === null ? any : (list.find((item) => item.id === id)?.name ?? "?");
}

function inActivity(activityId: number | null, options: EditorOptions): string {
  return activityId === null ? "" : ` en ${nameOf(options.activities, activityId).toLowerCase()}`;
}

export function badgeLevels(
  badgeId: number | null,
  activityId: number | null,
  options: EditorOptions,
): { id: number; name: string }[] {
  const badge = options.badges.find((item) => item.id === badgeId);
  return badge?.hasLevel ? (badge.levels[activityId ?? ""] ?? []) : [];
}

export function conditionText(condition: Condition, options: EditorOptions): string {
  const no = condition.invert;
  switch (condition.kind) {
    case "event": {
      const as =
        condition.isLeader === null
          ? ""
          : condition.isLeader
            ? " comme encadrant"
            : " comme participant";
      return `${no ? "ne pas avoir" : "avoir"} participé à « ${condition.eventTitle} »${as}`;
    }
    case "role": {
      const role = nameOf(options.roles, condition.roleId, "détenteur d’un rôle").toLowerCase();
      return `${no ? "ne pas être" : "être"} ${role}${inActivity(condition.activityId, options)}`;
    }
    case "badge": {
      const badge =
        condition.badgeId === null
          ? "un badge"
          : `le badge ${nameOf(options.badges, condition.badgeId).toLowerCase()}`;
      const level = badgeLevels(condition.badgeId, condition.activityId, options).find(
        (item) => item.id === condition.level,
      );
      const suffix = level ? ` (${level.name.toLowerCase()})` : "";
      const activity = inActivity(condition.activityId, options);
      return `${no ? "ne pas avoir" : "avoir"} ${badge}${suffix}${activity}`;
    }
    case "license": {
      if (condition.categories.length === 0) {
        return "une licence à préciser";
      }
      const categories = condition.categories.join(", ");
      return `${no ? "ne pas avoir" : "avoir"} une licence ${categories}`;
    }
    case "seniority":
      if (condition.maxSeniority === 0) {
        return `${no ? "ne pas être" : "être"} nouveau cette saison`;
      }
      return `avoir une ancienneté de licence ${no ? "de plus de" : "maximale de"} ${seasons(condition.maxSeniority)}`;
  }
}

/**
 * How the server combines the conditions (see `UserGroup`): allowed values of a
 * kind are alternatives ("ou"), refused ones all apply ("et"), as do the kinds.
 */
export function requirementText(conditions: Condition[], options: EditorOptions): string {
  const kinds = [...new Set(conditions.map((condition) => condition.kind))];
  return kinds
    .map((kind) => {
      const same = conditions.filter((condition) => condition.kind === kind);
      const text = (list: Condition[]) => list.map((c) => conditionText(c, options));
      const allowed = text(same.filter((c) => !c.invert)).join(" ou ");
      const refused = text(same.filter((c) => c.invert));
      return [allowed, ...refused].filter(Boolean).join(" et ");
    })
    .join(", et ");
}

export function restrictionsText(conditions: Condition[], options: EditorOptions): string {
  if (conditions.length === 0) {
    return "Ouverte à tous les adhérents";
  }
  return capitalize(requirementText(conditions, options));
}

export function pricesText(items: PaymentItem[]): string {
  const amounts = items.flatMap((item) =>
    item.prices.filter((price) => price.enabled).map((price) => price.amount),
  );
  if (amounts.length === 0) {
    return "Gratuit";
  }
  const lowest = amounts.reduce((a, b) => (Number(b) < Number(a) ? b : a));
  const from = amounts.length > 1 ? "à partir de " : "";
  const titles = items.map((item) => item.title).join(", ");
  return `${titles} · ${from}${priceText(lowest)} €`;
}

export function descriptionText(draft: EventDraft): string {
  const empty = "Pas encore remplie";
  if (draft.guided && !Object.values(draft.guided.values).some((value) => value.trim())) {
    return empty;
  }
  const line =
    draft.description
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[#*_~>|`]/g, "")
      .split("\n")
      .map((part) => part.trim())
      .find((part) => part && !part.endsWith(":")) ?? empty;
  return line.length > 90 ? `${line.slice(0, 88)}…` : line;
}
