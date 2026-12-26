import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SectionEditor, errorMessages } from "@/islands/EventEditor/SectionEditor";
import { SECTION_ICONS, SECTION_NAMES, summary } from "@/islands/EventEditor/summaries";
import type { Editor } from "@/islands/EventEditor/useEditor";
import type { EventEditorProps, SectionKey } from "@/types/eventEditor";
import { classNames } from "primereact/utils";

export interface RowsProps {
  sections: SectionKey[];
  editor: Editor;
  props: EventEditorProps;
  opened: SectionKey | null;
  showMissing: boolean;
  onToggle: (section: SectionKey) => void;
}

/** One row per setting, opened in place. */
export function Rows({ sections, editor, props, opened, showMissing, onToggle }: RowsProps) {
  return (
    <div className="ee-card">
      {sections.map((section) => {
        const open = opened === section;
        const changed = props.mode !== "new" && editor.changes.includes(section);
        // The content sections only tell their errors once opened
        const error =
          errorMessages({ editor, props }, section, showMissing)[0] ??
          editor.errors.find((item) => item.section === section && showMissing)?.message;
        return (
          <div key={section} className={classNames("ee-row-item", { "is-open": open })}>
            <button
              type="button"
              id={`ee-open-${section}`}
              className="ee-row-item__head"
              aria-expanded={open}
              onClick={() => onToggle(section)}
            >
              <span className={SECTION_ICONS[section]} aria-hidden="true" />
              <strong>{SECTION_NAMES[section]}</strong>
              <span className={classNames("ee-row-item__value", { "is-invalid": error })}>
                {error ?? summary(section, editor.state.draft, props.options, editor.hasPhoto)}
              </span>
              <span>{changed && <Badge variant="info">Modifié</Badge>}</span>
              <span
                className={classNames("pi", open ? "pi-chevron-up" : "pi-chevron-down")}
                aria-hidden="true"
              />
            </button>
            {open && (
              <section
                id={`ee-panel-${section}`}
                className="ee-row-item__body"
                aria-label={SECTION_NAMES[section]}
                tabIndex={-1}
              >
                <SectionEditor
                  section={section}
                  editor={editor}
                  props={props}
                  showMissing={showMissing}
                />
                {changed && (
                  <Button
                    variant="text"
                    icon={<i className="pi pi-undo" />}
                    onClick={() => editor.dispatch({ type: "undo", section })}
                  >
                    Rétablir
                  </Button>
                )}
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}
