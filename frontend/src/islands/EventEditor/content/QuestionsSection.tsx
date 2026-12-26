import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { TextInput, Textarea } from "@/components/ui/TextInput";
import type { Question, QuestionType } from "@/types/eventEditor";
import { useId, useState } from "react";
import { choiceList, hasChoices } from "./checks";
import {
  CopyFromEvent,
  Errors,
  type EventContent,
  type SectionProps,
  useFocusRequest,
} from "./common";
import { QUESTION_TYPES, copyQuestions, moveQuestion, newQuestion } from "./questions";
import { searchActivityIds } from "./searchActivities";

function answerCount(count: number): string {
  return `${count} réponse${count > 1 ? "s" : ""}`;
}

function summary(question: Question): string {
  return [
    QUESTION_TYPES.find((type) => type.value === question.type)?.label,
    question.required && "obligatoire",
    !question.enabled && "désactivée",
    question.answerCount > 0 && answerCount(question.answerCount),
  ]
    .filter(Boolean)
    .join(" · ");
}

interface QuestionEditorProps {
  id: string;
  question: Question;
  onChange: (question: Question) => void;
  onClose: () => void;
  onDelete: () => void;
}

function QuestionEditor({ id, question, onChange, onClose, onDelete }: QuestionEditorProps) {
  const set = (patch: Partial<Question>) => onChange({ ...question, ...patch });
  return (
    <>
      <Field id={`${id}-title`} label="Question">
        <TextInput value={question.title} onChange={(title) => set({ title })} maxLength={256} />
      </Field>
      <Field id={`${id}-description`} label="Précision (facultatif)">
        <Textarea
          rows={2}
          value={question.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </Field>
      <Field id={`${id}-type`} label="Type de réponse">
        <Select
          options={QUESTION_TYPES}
          value={question.type}
          onChange={(type) => set({ type: type as QuestionType })}
        />
      </Field>
      {hasChoices(question.type) && (
        <Field id={`${id}-choices`} label="Choix, un par ligne">
          {/* Empty lines stay while typing; they are dropped when leaving the field */}
          <Textarea
            value={question.choices.join("\n")}
            onChange={(event) => set({ choices: event.target.value.split("\n") })}
            onBlur={() => set({ choices: choiceList(question.choices) })}
          />
        </Field>
      )}
      <div className="ec-actions">
        <Switch checked={question.required} onChange={(required) => set({ required })}>
          Réponse obligatoire
        </Switch>
        <Switch checked={question.enabled} onChange={(enabled) => set({ enabled })}>
          Question active
        </Switch>
      </div>
      <div className="ec-actions">
        <Button variant="secondary" icon={<i className="pi pi-check" />} onClick={onClose}>
          Terminé
        </Button>
        {question.answerCount === 0 ? (
          <Button variant="danger" icon={<i className="pi pi-trash" />} onClick={onDelete}>
            Supprimer
          </Button>
        ) : (
          <span className="ec-help">
            {answerCount(question.answerCount)} : on peut la désactiver, pas la supprimer.
          </span>
        )}
      </div>
    </>
  );
}

export default function QuestionsSection({ draft, onChange, props, showMissing }: SectionProps) {
  const id = useId();
  const focus = useFocusRequest();
  const [open, setOpen] = useState<number | null>(null);
  const [copying, setCopying] = useState(false);
  const [moved, setMoved] = useState("");
  const { questions } = draft;
  const setQuestions = (next: Question[]) => onChange({ questions: next });

  const move = (i: number, step: 1 | -1) => {
    const target = i + step;
    setQuestions(moveQuestion(questions, i, step));
    setOpen(open === i ? target : open === target ? i : open);
    // At an end of the list the button used is disabled: take the other one
    const atEnd = step < 0 ? target === 0 : target === questions.length - 1;
    focus(`${id}-${(step < 0) !== atEnd ? "up" : "down"}-${target}`);
    setMoved(`Question déplacée en position ${target + 1} sur ${questions.length}.`);
  };

  const copy = (content: EventContent, replace: boolean) => {
    if (content.questions.length === 0) {
      return "Cette sortie ne possède pas de questions.";
    }
    setQuestions(copyQuestions(questions, content.questions, replace));
    setOpen(null);
    return "Questions copiées.";
  };

  return (
    <div className="ec-stack">
      {questions.length === 0 && (
        <p className="ec-help">
          Les inscrits n’ont aucune question à remplir. Exemples : covoiturage, matériel, allergies.
        </p>
      )}
      <output className="ec-sr">{moved}</output>
      <ol className="ec-list">
        {questions.map((question, i) => {
          const name = question.title || "Nouvelle question";
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: new questions have no id, fields are controlled
            <li key={i} className="ec-box ec-stack">
              <div className="ec-line">
                <div className="ec-grow">
                  <strong>{name}</strong>
                  <div className="ec-help">{summary(question)}</div>
                </div>
                <div className="ec-buttons">
                  <IconButton
                    id={`${id}-up-${i}`}
                    icon="pi pi-chevron-up"
                    label={`Monter : ${name}`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <IconButton
                    id={`${id}-down-${i}`}
                    icon="pi pi-chevron-down"
                    label={`Descendre : ${name}`}
                    disabled={i === questions.length - 1}
                    onClick={() => move(i, 1)}
                  />
                  <IconButton
                    id={`${id}-edit-${i}`}
                    icon="pi pi-pencil"
                    label={`Modifier : ${name}`}
                    aria-expanded={open === i}
                    onClick={() => setOpen(open === i ? null : i)}
                  />
                </div>
              </div>
              {open === i && (
                <QuestionEditor
                  id={`${id}-question-${i}`}
                  question={question}
                  onChange={(next) => setQuestions(questions.map((q, n) => (n === i ? next : q)))}
                  onClose={() => {
                    setOpen(null);
                    focus(`${id}-edit-${i}`);
                  }}
                  onDelete={() => {
                    setOpen(null);
                    focus(`${id}-add`);
                    setQuestions(questions.filter((_, n) => n !== i));
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
      <Errors section="questions" draft={draft} options={props.options} showMissing={showMissing} />
      <div className="ec-actions">
        <Button
          id={`${id}-add`}
          variant="secondary"
          icon={<i className="pi pi-plus" />}
          onClick={() => {
            setQuestions([...questions, newQuestion()]);
            setOpen(questions.length);
            focus(`${id}-question-${questions.length}-title`);
          }}
        >
          Ajouter une question
        </Button>
        <Button
          variant="text"
          icon={<i className="pi pi-copy" />}
          aria-expanded={copying}
          onClick={() => setCopying(!copying)}
        >
          Copier d'une autre sortie
        </Button>
      </div>
      {copying && (
        <CopyFromEvent
          activityIds={searchActivityIds(draft)}
          urls={props.urls}
          eventId={props.eventId}
          replaceLabel="Remplacer les questions actuelles"
          onCopy={copy}
        />
      )}
    </div>
  );
}
