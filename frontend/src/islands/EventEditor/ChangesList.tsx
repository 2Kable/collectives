import { Button } from "@/components/ui/Button";
import { SECTION_NAMES, plural, summary } from "@/islands/EventEditor/summaries";
import type { Editor } from "@/islands/EventEditor/useEditor";
import type { EventEditorProps } from "@/types/eventEditor";

export function changesTitle(count: number, mode: EventEditorProps["mode"]): string {
  if (mode === "edit") {
    return count ? plural(count, "modification") : "Rien à enregistrer";
  }
  if (count === 0) {
    return "Aucun changement";
  }
  return count > 1 ? `${count} choix différents` : "1 choix différent";
}

interface ChangesListProps {
  editor: Editor;
  props: EventEditorProps;
}

/** What differs from the source or the saved event, before and after. */
export function ChangesList({ editor, props }: ChangesListProps) {
  const { draft, baseline } = editor.state;
  const hadPhoto = Boolean(props.photoUrl);
  const against = props.source
    ? `par rapport à « ${props.source.title} »`
    : "depuis la version en ligne";

  return (
    <div className="ee-changes">
      <h2 tabIndex={-1}>{changesTitle(editor.changes.length, props.mode)}</h2>
      <p className="ee-hint">{against}</p>
      <ul>
        {editor.changes.map((section) => {
          const before = summary(section, baseline, props.options, hadPhoto);
          const after = summary(section, draft, props.options, editor.hasPhoto);
          return (
            <li key={section}>
              <div className="ee-changes__head">
                <strong>{SECTION_NAMES[section]}</strong>
                <Button
                  variant="text"
                  compact
                  aria-label={`Rétablir : ${SECTION_NAMES[section]}`}
                  onClick={(event) => {
                    // The entry disappears: keep the focus in the list
                    const list = event.currentTarget.closest(".ee-changes");
                    editor.dispatch({ type: "undo", section });
                    list?.querySelector("h2")?.focus();
                  }}
                >
                  Rétablir
                </Button>
              </div>
              <s>{before}</s>
              <p>{after === before ? "Contenu modifié" : after}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
