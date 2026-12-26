import { Field } from "@/components/ui/Field";
import { TextInput, Textarea } from "@/components/ui/TextInput";
import type { GuidedField } from "@/types/eventEditor";
import { useId, useRef } from "react";
import { Documents } from "./Documents";
import { MarkdownEditor } from "./MarkdownEditor";
import { Pill, type SectionProps } from "./common";
import { generateDescription, parseDescription } from "./guided";
import { markdownLink, useDocuments } from "./useDocuments";

function GuidedInput({
  field,
  value,
  onChange,
}: {
  field: GuidedField;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const label = field.suffix.trim() ? `${field.label} (${field.suffix.trim()})` : field.label;
  return (
    <Field id={id} label={label} className={field.multiline ? "ec-wide" : undefined}>
      {field.multiline ? (
        <Textarea rows={3} value={value} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <TextInput value={value} onChange={onChange} />
      )}
    </Field>
  );
}

export default function DescriptionSection({ draft, onChange, props }: SectionProps) {
  const { guidedFields, template } = props.options;
  const reasonId = useId();
  const panes = useRef<HTMLDivElement>(null);
  // Uploads end later: append to the text as it is then
  const text = useRef(draft.description);
  text.current = draft.description;
  const store = useDocuments(props);

  const guided = guidedFields.length > 0 ? draft.guided : null;
  const parsed = guided ? null : parseDescription(template, guidedFields, draft.description);

  const setText = (description: string) => onChange({ description });
  const insert = (markdown: string) => {
    const current = text.current;
    const field = panes.current?.querySelector("textarea");
    const start = field?.selectionStart ?? current.length;
    const end = field?.selectionEnd ?? current.length;
    text.current = current.slice(0, start) + markdown + current.slice(end);
    setText(text.current);
  };
  const uploadIntoText = async (files: File[]) => {
    const added = await store.upload(files);
    if (added.length) {
      insert(added.map(markdownLink).join("\n"));
    }
  };

  const setValue = (key: string, value: string) => {
    const values = { ...guided?.values, [key]: value };
    onChange({ guided: { values }, description: generateDescription(template, values) });
  };

  return (
    <div className="ec-stack">
      {guidedFields.length > 0 && (
        <fieldset className="ec-pills" aria-label="Façon d'écrire">
          {guided || parsed ? (
            <Pill
              pressed={Boolean(guided)}
              onClick={() => parsed && onChange({ guided: { values: parsed } })}
            >
              Fiche guidée
            </Pill>
          ) : (
            <button type="button" className="ec-pill" disabled aria-describedby={reasonId}>
              Fiche guidée
            </button>
          )}
          <Pill pressed={!guided} onClick={() => onChange({ guided: null })}>
            Texte libre
          </Pill>
        </fieldset>
      )}
      {guidedFields.length > 0 && !guided && !parsed && (
        <p id={reasonId} className="ec-help">
          Le texte s'écarte du modèle du club : revenir à la fiche guidée en ferait perdre une
          partie.
        </p>
      )}
      {guided ? (
        <>
          <div className="ec-grid">
            {guidedFields.map((field) => (
              <GuidedInput
                key={field.key}
                field={field}
                value={guided.values[field.key] ?? ""}
                onChange={(value) => setValue(field.key, value)}
              />
            ))}
          </div>
          <p className="ec-help">Les champs vides ne sont pas affichés.</p>
        </>
      ) : (
        <MarkdownEditor
          value={draft.description}
          onChange={setText}
          panes={panes}
          onFiles={uploadIntoText}
        />
      )}
      <Documents
        activityIds={draft.activityIds}
        props={props}
        store={store}
        onInsert={guided ? undefined : insert}
      />
    </div>
  );
}
