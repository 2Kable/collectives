/** Checks of the content sections, repeating the server's rules before saving. */
import type { Condition, EditorOptions, EventDraft, SectionKey } from "@/types/eventEditor";
import { frenchAmount, isAmount } from "./amount";
import { badgeLevels } from "./text";

export interface ContentIssue {
  section: SectionKey;
  message: string;
  /** Something not filled in yet: only shown once the user tries to go on. */
  missing: boolean;
}

const WHATSAPP_LINK =
  /^https:\/\/chat\.whatsapp\.com\/(?:invite\/)?[A-Za-z0-9]{1,200}\/?(?:[?#].*)?$/;

export function hasChoices(type: string): boolean {
  return type === "SingleChoice" || type === "MultipleChoices";
}

export function choiceList(choices: string[]): string[] {
  return choices.map((choice) => choice.trim()).filter(Boolean);
}

function lacksLicense(conditions: Condition[]): boolean {
  return conditions.some((c) => c.kind === "license" && c.categories.length === 0);
}

/** Badge conditions the server would refuse for lack of a level. */
function levelIssues(conditions: Condition[], options: EditorOptions) {
  return conditions.flatMap((condition) => {
    if (condition.kind !== "badge") {
      return [];
    }
    const badge = options.badges.find((item) => item.id === condition.badgeId);
    if (!badge?.requiresLevel) {
      return [];
    }
    const levels = badgeLevels(badge.id, condition.activityId, options);
    const name = `« ${badge.name} »`;
    if (levels.length === 0) {
      const remedy = badge.hasLevel
        ? "pour cette activité : choisissez une autre activité ou un autre badge"
        : ": choisissez un autre badge";
      return [{ message: `Le badge ${name} n'a aucun niveau ${remedy}.`, missing: false }];
    }
    if (condition.level === null) {
      return [{ message: `Précisez le niveau du badge ${name}.`, missing: true }];
    }
    return [];
  });
}

export function contentIssues(draft: EventDraft, options: EditorOptions): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const add = (section: SectionKey, message: string, missing = false) => {
    if (!issues.some((issue) => issue.section === section && issue.message === message)) {
      issues.push({ section, message, missing });
    }
  };

  if (lacksLicense(draft.restrictions)) {
    add("restrictions", "Choisissez au moins un type de licence.", true);
  }
  for (const issue of levelIssues(draft.restrictions, options)) {
    add("restrictions", issue.message, issue.missing);
  }

  const items = options.paymentsEnabled ? draft.items : [];
  const titles = new Set<string>();
  for (const item of items) {
    const title = item.title.trim().toLowerCase();
    if (!title) {
      add("prices", "Donnez un nom à chaque objet de paiement.", true);
    } else if (titles.has(title)) {
      add("prices", `Plusieurs objets portent le nom « ${item.title.trim()} ».`);
    }
    titles.add(title);

    for (const price of item.prices) {
      if (!price.title.trim()) {
        add("prices", "Donnez un nom à chaque tarif.", true);
      }
      if (!price.amount) {
        add("prices", "Indiquez le prix de chaque tarif.", true);
      } else if (!isAmount(price.amount)) {
        add("prices", `« ${frenchAmount(price.amount)} » n'est pas un prix.`);
      } else if (Number(price.amount) > options.maxPrice) {
        add("prices", `Un prix ne peut pas dépasser ${options.maxPrice} €.`);
      }
      if (lacksLicense(price.restrictions)) {
        add("prices", "Choisissez au moins un type de licence pour le tarif réservé.", true);
      }
      for (const issue of levelIssues(price.restrictions, options)) {
        add("prices", `Tarif réservé : ${issue.message}`, issue.missing);
      }
    }
  }

  for (const question of draft.questions) {
    if (!question.title.trim()) {
      add("questions", "Écrivez l’intitulé de chaque question.", true);
    }
    if (hasChoices(question.type) && choiceList(question.choices).length === 0) {
      const name = question.title.trim() || "Question";
      add("questions", `« ${name} » : ajoutez au moins un choix.`, true);
    }
  }

  const link = draft.whatsappLink.trim();
  if (options.whatsappEnabled && link && !WHATSAPP_LINK.test(link)) {
    add(
      "whatsapp",
      "Le lien doit être un lien d'invitation WhatsApp, de la forme https://chat.whatsapp.com/…",
    );
  }
  return issues;
}

export function contentErrors(
  draft: EventDraft,
  options: EditorOptions,
): { section: SectionKey; message: string }[] {
  return contentIssues(draft, options).map(({ section, message }) => ({ section, message }));
}
