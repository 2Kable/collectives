/** Changes of the list of questions. */
import type { Question, QuestionType } from "@/types/eventEditor";

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "SingleChoice", label: "Choix unique" },
  { value: "MultipleChoices", label: "Choix multiples" },
  { value: "Numeric", label: "Nombre" },
  { value: "Text", label: "Texte libre" },
  { value: "YesNo", label: "Oui ou non" },
];

export function newQuestion(): Question {
  return {
    id: null,
    title: "",
    description: "",
    type: "SingleChoice",
    choices: [],
    required: false,
    enabled: true,
    answerCount: 0,
  };
}

export function moveQuestion(questions: Question[], index: number, step: 1 | -1): Question[] {
  const next = [...questions];
  const [moved] = next.splice(index, 1);
  next.splice(index + step, 0, moved);
  return next;
}

/** Answered questions cannot be deleted: they are disabled, like when the server replaces them. */
export function copyQuestions(
  present: Question[],
  copied: Question[],
  replace: boolean,
): Question[] {
  const kept = replace
    ? present.filter((q) => q.answerCount > 0).map((q) => ({ ...q, enabled: false }))
    : present;
  return [...kept, ...copied];
}
