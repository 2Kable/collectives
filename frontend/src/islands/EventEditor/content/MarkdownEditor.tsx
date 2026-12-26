/** Free text in Markdown, with its toolbar and preview. */
import { IconButton } from "@/components/ui/IconButton";
import { Notice } from "@/components/ui/Notice";
import { Textarea } from "@/components/ui/TextInput";
import { classNames } from "primereact/utils";
import { type KeyboardEvent, type RefObject, useEffect, useState } from "react";
import { Pill } from "./common";
import { type Format, type Selection, format } from "./format";
import { renderMarkdown } from "./markdown";

const TOOLS: { format: Format; label: string; icon: string }[] = [
  { format: "bold", label: "Gras", icon: "ec-glyph ec-glyph--bold" },
  { format: "italic", label: "Italique", icon: "ec-glyph ec-glyph--italic" },
  { format: "strike", label: "Barré", icon: "ec-glyph ec-glyph--strike" },
  { format: "heading", label: "Titre", icon: "ec-glyph ec-glyph--heading" },
  { format: "list", label: "Liste", icon: "pi pi-list" },
  { format: "orderedList", label: "Liste numérotée", icon: "ec-glyph ec-glyph--ordered" },
  { format: "table", label: "Tableau", icon: "pi pi-table" },
  { format: "link", label: "Lien hypertexte", icon: "pi pi-link" },
  { format: "image", label: "Image en ligne", icon: "pi pi-image" },
];

const VIEWS = [
  { value: "write", label: "Écrire" },
  { value: "preview", label: "Aperçu" },
  { value: "both", label: "Côte à côte" },
];

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Element around the text field, to find it: the kit field takes no ref. */
  panes: RefObject<HTMLDivElement>;
  /** Files pasted or dropped into the text. */
  onFiles: (files: File[]) => void;
}

export function MarkdownEditor({ value, onChange, panes, onFiles }: MarkdownEditorProps) {
  const [view, setView] = useState("write");
  const [help, setHelp] = useState(false);
  const [full, setFull] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);

  // Selects what was just inserted, once the new text is in the field
  useEffect(() => {
    if (selection) {
      const field = panes.current?.querySelector("textarea");
      field?.focus();
      field?.setSelectionRange(selection.start, selection.end);
      setSelection(null);
    }
  }, [selection, panes]);

  const apply = (kind: Format) => {
    const field = panes.current?.querySelector("textarea");
    const start = field?.selectionStart ?? value.length;
    const end = field?.selectionEnd ?? value.length;
    const next = format({ value, start, end }, kind);
    onChange(next.value);
    setSelection(next);
  };

  const leaveFullScreen = (event: KeyboardEvent) => {
    if (full && event.key === "Escape") {
      // Leaves the full screen only, not the section around it
      event.preventDefault();
      event.stopPropagation();
      setFull(false);
    }
  };

  const takeFiles = (event: { preventDefault: () => void }, files: FileList | undefined) => {
    if (files?.length) {
      event.preventDefault();
      onFiles([...files]);
    }
  };

  return (
    <div
      className={classNames("ec-editor", { "ec-editor--full": full })}
      onKeyDown={leaveFullScreen}
    >
      <div className="ec-toolbar" role="toolbar" aria-label="Mise en forme">
        {TOOLS.map((tool) => (
          <IconButton
            key={tool.format}
            icon={tool.icon}
            label={tool.label}
            title={tool.label}
            disabled={view === "preview"}
            onClick={() => apply(tool.format)}
          />
        ))}
        <IconButton
          icon="pi pi-question-circle"
          label="Aide sur la mise en forme"
          title="Aide"
          aria-expanded={help}
          onClick={() => setHelp(!help)}
        />
        <IconButton
          icon={full ? "pi pi-window-minimize" : "pi pi-window-maximize"}
          label={full ? "Quitter le plein écran" : "Plein écran"}
          title="Plein écran"
          onClick={() => setFull(!full)}
        />
      </div>
      <fieldset className="ec-pills" aria-label="Affichage">
        {VIEWS.map((option) => (
          <Pill
            key={option.value}
            pressed={view === option.value}
            onClick={() => setView(option.value)}
          >
            {option.label}
          </Pill>
        ))}
      </fieldset>
      {help && (
        <Notice>
          **gras**, _italique_, ~~barré~~, ### titre, - liste, [texte](adresse du lien).{" "}
          <a
            href="https://docs.framasoft.org/fr/mattermost/help/messaging/formatting-text.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            Aide complète
          </a>
        </Notice>
      )}
      <div ref={panes} className={classNames("ec-panes", { "ec-panes--both": view === "both" })}>
        {view !== "preview" && (
          <Textarea
            aria-label="Description"
            rows={12}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onPaste={(event) => takeFiles(event, event.clipboardData?.files)}
            onDrop={(event) => takeFiles(event, event.dataTransfer?.files)}
          />
        )}
        {view !== "write" && (
          <section className="ec-preview" aria-label="Aperçu">
            {renderMarkdown(value)}
          </section>
        )}
      </div>
    </div>
  );
}
