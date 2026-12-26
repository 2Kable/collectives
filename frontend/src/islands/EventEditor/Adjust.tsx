import { Button, ButtonLink } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Sheet } from "@/components/ui/Sheet";
import { ChangesList, changesTitle } from "@/islands/EventEditor/ChangesList";
import { PHRASE_SECTIONS, Phrase } from "@/islands/EventEditor/Phrase";
import { Rows } from "@/islands/EventEditor/Rows";
import { SectionEditor, errorMessages } from "@/islands/EventEditor/SectionEditor";
import { shownSections } from "@/islands/EventEditor/rules";
import { SECTION_NAMES } from "@/islands/EventEditor/summaries";
import type { Editor } from "@/islands/EventEditor/useEditor";
import type { EventEditorProps, SectionKey } from "@/types/eventEditor";
import { type ReactNode, useState } from "react";

const GROUPS: { title: string; sections: SectionKey[] }[] = [
  { title: "À relire", sections: ["description", "photo", "tags"] },
  { title: "Inscriptions", sections: ["registration", "restrictions", "prices", "questions"] },
  { title: "Partage et affichage", sections: ["whatsapp", "visibility", "status"] },
];

interface AdjustProps {
  editor: Editor;
  props: EventEditorProps;
  opened: SectionKey | null;
  showMissing: boolean;
  onToggle: (section: SectionKey) => void;
  /** Present when the event is being built from zero. */
  onBackToGuide?: () => void;
  onChangeModel?: () => void;
  /** Save button, shown in the side panel and in the bar of phones. */
  saveButton: ReactNode;
  /** Outcome of the last attempt to save. */
  status: ReactNode;
}

export function Adjust({
  editor,
  props,
  opened,
  showMissing,
  onToggle,
  onBackToGuide,
  onChangeModel,
  saveButton,
  status,
}: AdjustProps) {
  const [listOpen, setListOpen] = useState(false);
  const { draft } = editor.state;
  const withChanges = props.mode !== "new";
  const inPhrase = PHRASE_SECTIONS.find((section) => section === opened);
  // In the sentence, a missing word stands out from the start
  const invalid = (section: SectionKey) =>
    errorMessages({ editor, props }, section, true).length > 0;
  const toFix = showMissing ? editor.errors.length : 0;
  const cancelLink = (
    <a className="ee-cancel" href={props.urls.cancel}>
      {props.mode === "edit" ? "Annuler les modifications" : "Annuler"}
    </a>
  );

  return (
    <div className="ee-adjust">
      <div className="ee-main">
        <header className="ee-header">
          <h1 id="ee-heading" tabIndex={-1}>
            {props.mode === "edit" ? "Modifier la sortie" : "Nouvelle sortie"}
          </h1>
          {onBackToGuide && (
            <Button
              variant="text"
              icon={<i className="pi pi-arrow-left" />}
              onClick={onBackToGuide}
            >
              Revenir au guide
            </Button>
          )}
          {onChangeModel && (
            <Button variant="text" onClick={onChangeModel}>
              Changer de modèle
            </Button>
          )}
          {props.mode === "duplicate" && (
            <ButtonLink variant="text" href={props.urls.create}>
              Changer de modèle
            </ButtonLink>
          )}
          {props.urls.duplicate && (
            <ButtonLink
              variant="text"
              href={props.urls.duplicate}
              icon={<i className="pi pi-copy" />}
            >
              Dupliquer
            </ButtonLink>
          )}
        </header>

        {props.source && (
          <Notice icon={<i className="pi pi-copy" />}>
            Tout est repris de <strong>« {props.source.title} »</strong>. Changez seulement ce qui
            est différent.
          </Notice>
        )}
        {draft.status === "Cancelled" && (
          <Notice variant="danger" icon={<i className="pi pi-exclamation-triangle" />}>
            {editor.state.baseline.status === "Cancelled"
              ? "Cette sortie est annulée."
              : "La sortie sera annulée à l'enregistrement."}
          </Notice>
        )}

        <div className="ee-card">
          <Phrase
            draft={draft}
            options={props.options}
            opened={opened}
            invalid={invalid}
            onToggle={onToggle}
          />
          {inPhrase && (
            <section
              id={`ee-panel-${inPhrase}`}
              className="ee-phrase-editor"
              aria-label={SECTION_NAMES[inPhrase]}
              tabIndex={-1}
            >
              <SectionEditor
                section={inPhrase}
                editor={editor}
                props={props}
                showMissing={showMissing}
              />
              <Button
                variant="secondary"
                icon={<i className="pi pi-check" />}
                onClick={() => onToggle(inPhrase)}
              >
                Terminé
              </Button>
            </section>
          )}
        </div>

        {GROUPS.map((group) => (
          <section key={group.title} className="ee-section">
            <h2>{group.title}</h2>
            <Rows
              sections={shownSections(props.options, group.sections)}
              editor={editor}
              props={props}
              opened={opened}
              showMissing={showMissing}
              onToggle={onToggle}
            />
          </section>
        ))}
      </div>

      <aside className="ee-card ee-side" aria-label="Enregistrement">
        {withChanges && <ChangesList editor={editor} props={props} />}
        {status}
        {saveButton}
        {cancelLink}
      </aside>

      <div className="ee-bar">
        {status}
        <div className="ee-bar__row">
          {withChanges ? (
            <Button variant="text" onClick={() => setListOpen(true)}>
              {toFix ? `${toFix} à corriger` : changesTitle(editor.changes.length, props.mode)}
            </Button>
          ) : (
            cancelLink
          )}
          {saveButton}
        </div>
      </div>

      {listOpen && (
        <Sheet id="ee-changes" title="Changements" onClose={() => setListOpen(false)}>
          <ChangesList editor={editor} props={props} />
          {cancelLink}
        </Sheet>
      )}
    </div>
  );
}
