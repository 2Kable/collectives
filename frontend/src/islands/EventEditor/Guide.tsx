import { Button } from "@/components/ui/Button";
import { ChoiceCard } from "@/components/ui/ChoiceCard";
import { Notice } from "@/components/ui/Notice";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Sheet } from "@/components/ui/Sheet";
import { SectionEditor } from "@/islands/EventEditor/SectionEditor";
import { shownSections } from "@/islands/EventEditor/rules";
import PlacesSection from "@/islands/EventEditor/sections/PlacesSection";
import {
  SECTION_ICONS,
  SECTION_NAMES,
  plural,
  summary,
  whenText,
} from "@/islands/EventEditor/summaries";
import type { Editor } from "@/islands/EventEditor/useEditor";
import type { EventEditorProps, SectionKey } from "@/types/eventEditor";
import { classNames } from "primereact/utils";
import { useState } from "react";

interface Step {
  name: string;
  title: string;
  lead?: string;
  sections: SectionKey[];
}

/** The last step is the adjust screen. */
export const GUIDE_STEPS: Step[] = [
  { name: "Activité", title: "Que proposez-vous ?", sections: ["activity"] },
  {
    name: "Encadrement",
    title: "Qui encadre ?",
    lead: "Vous êtes responsable par défaut.",
    sections: ["leaders"],
  },
  {
    name: "Dates",
    title: "Quand partez-vous ?",
    lead: "Les dates d'inscription se règlent toutes seules : vous pourrez les ajuster.",
    sections: ["dates"],
  },
  {
    name: "Présentation",
    title: "Présentez la sortie",
    lead: "Le titre suffit pour continuer.",
    sections: ["title", "description", "photo", "tags"],
  },
  {
    name: "Inscriptions",
    title: "Comment s'inscrit-on ?",
    sections: ["places", "registration", "restrictions", "visibility"],
  },
  {
    name: "Options",
    title: "Avez-vous besoin de…",
    lead: "Tout est facultatif. Passez à la suite si rien ne vous concerne.",
    sections: ["prices", "questions", "whatsapp"],
  },
  { name: "Relecture", title: "Relisez et publiez", sections: ["status"] },
];

export const REVIEW_STEP = GUIDE_STEPS.length - 1;

/** Optional settings, asked as a question and opened on demand. */
const OPTIONAL: Partial<Record<SectionKey, { title: string; hint: string }>> = {
  restrictions: {
    title: "Réserver la sortie à certains adhérents",
    hint: "Niveau, rôle, licence, ancienneté…",
  },
  visibility: { title: "Visibilité et affichage", hint: "" },
  prices: {
    title: "Faire payer une participation ?",
    hint: "Frais, nuitée, transport… avec plusieurs tarifs.",
  },
  questions: {
    title: "Poser des questions aux inscrits ?",
    hint: "Covoiturage, matériel, allergies…",
  },
  whatsapp: {
    title: "Partager un groupe WhatsApp ?",
    hint: "Le lien n'est visible que des inscrits.",
  },
};

interface GuideProps {
  editor: Editor;
  props: EventEditorProps;
  step: number;
  /** Highest step reached: earlier ones tell whether something is missing. */
  reached: number;
  showMissing: boolean;
  /** A step with errors was asked to go on once. */
  warned: boolean;
  onStep: (step: number) => void;
  onContinue: () => void;
  /** Goes back to the start screen. */
  onReuse: () => void;
}

function Disclosure({
  section,
  editor,
  props,
  showMissing,
}: { section: SectionKey } & Pick<GuideProps, "editor" | "props" | "showMissing">) {
  const [open, setOpen] = useState(false);
  const { draft } = editor.state;
  const inUse =
    section === "visibility" ||
    (section === "restrictions" && draft.restrictions.length > 0) ||
    (section === "prices" && draft.items.length > 0) ||
    (section === "questions" && draft.questions.length > 0) ||
    (section === "whatsapp" && draft.whatsappLink !== "");
  const text = OPTIONAL[section];

  return (
    <div className="ee-card ee-disclosure">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={SECTION_ICONS[section]} aria-hidden="true" />
        <span className="ee-disclosure__text">
          <strong>{text?.title}</strong>
          <span className="ee-hint">
            {inUse ? summary(section, draft, props.options, editor.hasPhoto) : text?.hint}
          </span>
        </span>
        <span className={classNames("pi", open ? "pi-chevron-up" : "pi-chevron-down")} />
      </button>
      {open && (
        <div className="ee-disclosure__body">
          <SectionEditor
            section={section}
            editor={editor}
            props={props}
            showMissing={showMissing}
          />
        </div>
      )}
    </div>
  );
}

function Registration({
  editor,
  props,
  showMissing,
}: Pick<GuideProps, "editor" | "props" | "showMissing">) {
  const { draft } = editor.state;
  const hasOnline = draft.numOnlineSlots > 0 || draft.numWaitingList > 0;
  // Stays chosen while the number of online places is being typed
  const [online, setOnline] = useState(hasOnline);
  const choose = (value: boolean) => {
    setOnline(value);
    const patch = value
      ? { numOnlineSlots: draft.numOnlineSlots || draft.numSlots }
      : { numOnlineSlots: 0, numWaitingList: 0 };
    editor.dispatch({ type: "patch", patch });
  };
  const choices = [
    {
      value: true,
      label: "En ligne, sur le site",
      help: "Les adhérents s'inscrivent eux-mêmes.",
    },
    {
      value: false,
      label: "Auprès de l'encadrant",
      help: "Vous inscrivez les participants depuis la page de la sortie.",
    },
  ];
  const sectionProps = { editor, props, showMissing };

  return (
    <>
      <fieldset className="ee-group" aria-label="Façon de s'inscrire">
        {choices.map((choice) => (
          <ChoiceCard
            key={String(choice.value)}
            name="ee-how"
            value={String(choice.value)}
            checked={online === choice.value}
            onChange={() => choose(choice.value)}
            label={
              <>
                <strong>{choice.label}</strong>
                <span className="ee-hint">{choice.help}</span>
              </>
            }
          />
        ))}
      </fieldset>
      <div className="ee-card ee-pad ee-stack">
        {online ? (
          <SectionEditor section="places" {...sectionProps} />
        ) : (
          <PlacesSection editor={editor} props={props} online={false} />
        )}
        {online && (
          <div className="ee-stack ee-divided">
            <h2>Dates d'inscription</h2>
            <SectionEditor section="registration" {...sectionProps} />
          </div>
        )}
      </div>
      <Disclosure section="restrictions" {...sectionProps} />
      <Disclosure section="visibility" {...sectionProps} />
    </>
  );
}

function Preview({ editor, props }: Pick<GuideProps, "editor" | "props">) {
  const { draft } = editor.state;
  const icons = props.options.activities.filter((item) => draft.activityIds.includes(item.id));
  const type = props.options.types.find((item) => item.id === draft.eventTypeId);
  return (
    <aside className="ee-preview" aria-label="Aperçu">
      <p className="ee-hint">Aperçu dans la liste</p>
      <div className="ee-card">
        <div className="ee-pad">
          <div className="ee-preview__icons">
            {[type, ...icons].map(
              (item) => item && <img key={item.iconUrl} src={item.iconUrl} alt={item.name} />,
            )}
          </div>
          <strong>{draft.title || "Titre de la sortie"}</strong>
          <span className="ee-hint">{whenText(draft)}</span>
          <span className="ee-hint">{plural(draft.numSlots, "place")}</span>
        </div>
      </div>
    </aside>
  );
}

export function Guide(guide: GuideProps) {
  const { editor, props, step, reached, showMissing, warned, onStep, onContinue } = guide;
  const [menuOpen, setMenuOpen] = useState(false);
  const current = GUIDE_STEPS[step];
  const hasError = (sections: SectionKey[]) =>
    editor.errors.some((error) => sections.includes(error.section));

  const steps = (
    <ol className="ee-steps">
      {GUIDE_STEPS.map((item, index) => {
        const visited = index < reached && index < REVIEW_STEP;
        const invalid = visited && index !== step && hasError(item.sections);
        return (
          <li key={item.name}>
            <button
              type="button"
              className={classNames({
                "is-done": visited && !invalid,
                "is-invalid": invalid,
              })}
              aria-current={index === step ? "step" : undefined}
              onClick={() => {
                setMenuOpen(false);
                onStep(index);
              }}
            >
              <span className="ee-steps__number">{invalid ? "!" : index + 1}</span>
              {item.name}
              {invalid && <span className="visually-hidden"> : à compléter</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className="ee-guide">
      <nav className="ee-guide__nav" aria-label="Étapes">
        {steps}
      </nav>
      <div className="ee-main">
        <div className="ee-progress">
          <div className="ee-progress__text">
            <span>
              Étape {step + 1} sur {GUIDE_STEPS.length} · {current.name}
            </span>
            <Button variant="text" compact onClick={() => setMenuOpen(true)}>
              Toutes les étapes
            </Button>
          </div>
          <ProgressBar value={step + 1} max={GUIDE_STEPS.length} />
        </div>
        <header>
          <h1 id="ee-heading" tabIndex={-1}>
            {current.title}
          </h1>
          {current.lead && <p className="ee-lead">{current.lead}</p>}
        </header>
        {step === 0 && props.pastEvents.length > 0 && (
          <Button variant="text" onClick={guide.onReuse}>
            Repartir d'une sortie déjà faite
          </Button>
        )}
        {current.name === "Inscriptions" && (
          <Registration editor={editor} props={props} showMissing={showMissing} />
        )}
        {current.name === "Options" &&
          shownSections(props.options, current.sections).map((section) => (
            <Disclosure
              key={section}
              section={section}
              editor={editor}
              props={props}
              showMissing={showMissing}
            />
          ))}
        {current.name !== "Inscriptions" && current.name !== "Options" && (
          <div className="ee-card ee-pad ee-stack">
            {current.sections.map((section, index) => (
              <div key={section} className={classNames("ee-stack", { "ee-divided": index > 0 })}>
                {(section === "description" || section === "photo" || section === "tags") && (
                  <h2>{SECTION_NAMES[section]}</h2>
                )}
                <SectionEditor
                  section={section}
                  editor={editor}
                  props={props}
                  showMissing={showMissing}
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <Preview editor={editor} props={props} />

      <div className="ee-guide__bar">
        {warned && (
          <Notice variant="warning" live="status">
            Un point reste à compléter. Appuyez encore sur « Continuer » pour passer quand même.
          </Notice>
        )}
        <div className="ee-bar__row">
          {step > 0 ? (
            <Button
              variant="secondary"
              icon={<i className="pi pi-arrow-left" />}
              onClick={() => onStep(step - 1)}
            >
              Retour
            </Button>
          ) : (
            <a className="ee-cancel" href={props.urls.cancel}>
              Annuler
            </a>
          )}
          <Button onClick={onContinue}>Continuer</Button>
        </div>
      </div>

      {menuOpen && (
        <Sheet id="ee-steps" title="Étapes" onClose={() => setMenuOpen(false)}>
          {steps}
        </Sheet>
      )}
    </div>
  );
}
