import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Notice } from "@/components/ui/Notice";
import { Sheet } from "@/components/ui/Sheet";
import type { EventEditorProps } from "@/types/eventEditor";
import { useEffect, useId, useRef, useState } from "react";
import {
  type ListedDocument,
  activityDocuments,
  markdownLink,
  type useDocuments,
} from "./useDocuments";

interface DocumentsProps {
  props: EventEditorProps;
  activityIds: number[];
  store: ReturnType<typeof useDocuments>;
  /** Adds Markdown to the description; absent with the guided fields. */
  onInsert?: (markdown: string) => void;
}

function DocumentName({ doc }: { doc: ListedDocument }) {
  return (
    <a className="ec-grow ec-link" href={doc.url} target="_blank" rel="noopener noreferrer">
      <span className={doc.isImage ? "pi pi-image" : "pi pi-file"} aria-hidden="true" />
      {doc.name}
    </a>
  );
}

function InsertButton({ doc, onClick }: { doc: ListedDocument; onClick: () => void }) {
  return (
    <Button variant="text" aria-label={`Insérer ${doc.name}`} onClick={onClick}>
      {doc.isImage ? "Insérer l'image" : "Insérer le lien"}
    </Button>
  );
}

function ActivityDocuments({
  url,
  activityIds,
  onInsert,
  onClose,
}: {
  url: string;
  activityIds: number[];
  onInsert: DocumentsProps["onInsert"];
  onClose: () => void;
}) {
  const id = useId();
  const [documents, setDocuments] = useState<ListedDocument[] | null>(null);
  const [failed, setFailed] = useState(false);
  const ids = activityIds.join();

  useEffect(() => {
    activityDocuments(url, ids.split(",").map(Number))
      .then(setDocuments)
      .catch(() => setFailed(true));
  }, [url, ids]);

  return (
    <Sheet id={id} title="Documents de l'activité" onClose={onClose}>
      <output className="ec-help">
        {failed && "La liste n'a pas pu être chargée."}
        {!failed && !documents && "Chargement…"}
        {documents?.length === 0 && "Aucun document n'est déposé pour cette activité."}
      </output>
      <ul className="ec-list">
        {documents?.map((doc) => (
          <li key={doc.url} className="ec-line">
            <DocumentName doc={doc} />
            {onInsert && (
              <InsertButton
                doc={doc}
                onClick={() => {
                  onClose();
                  onInsert(markdownLink(doc));
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function Documents({ props, activityIds, store, onInsert }: DocumentsProps) {
  const { options, urls } = props;
  const { documents, status, error, upload, remove } = store;
  const input = useRef<HTMLInputElement>(null);
  const addId = useId();
  const [showActivity, setShowActivity] = useState(false);
  const extensions = options.documentExtensions;
  const megabytes = Math.round(options.maxDocumentBytes / 1024 / 1024);

  return (
    <fieldset className="ec-group ec-stack">
      <legend>
        Documents{" "}
        <span className="ec-help">
          ({documents.length} sur {options.maxDocuments})
        </span>
      </legend>
      {documents.length > 0 && (
        <ul className="ec-list ec-box">
          {documents.map((doc) => (
            <li key={doc.url} className="ec-line">
              <DocumentName doc={doc} />
              {onInsert && <InsertButton doc={doc} onClick={() => onInsert(markdownLink(doc))} />}
              {doc.deleteUrl && (
                <IconButton
                  icon="pi pi-trash"
                  label={`Supprimer ${doc.name}`}
                  onClick={async () => {
                    if (window.confirm(`Voulez-vous vraiment supprimer « ${doc.name} » ?`)) {
                      await remove(doc);
                      document.getElementById(addId)?.focus();
                    }
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="ec-actions">
        <Button
          id={addId}
          variant="secondary"
          icon={<i className="pi pi-upload" />}
          disabled={documents.length >= options.maxDocuments}
          onClick={() => input.current?.click()}
        >
          Ajouter un document
        </Button>
        {urls.activityDocuments && activityIds.length > 0 && (
          <Button variant="text" onClick={() => setShowActivity(true)}>
            Documents de l'activité
          </Button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          multiple
          aria-label="Choisir un document"
          accept={extensions.map((extension) => `.${extension}`).join(",")}
          onChange={(event) => {
            upload([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
      </div>
      <p className="ec-help">
        Formats : {extensions.join(", ")}. {megabytes} Mo maximum.
      </p>
      <output className="ec-help">{status}</output>
      {error && (
        <Notice variant="danger" live="alert">
          {error}
        </Notice>
      )}
      {showActivity && urls.activityDocuments && (
        <ActivityDocuments
          url={urls.activityDocuments}
          activityIds={activityIds}
          onInsert={onInsert}
          onClose={() => setShowActivity(false)}
        />
      )}
    </fieldset>
  );
}
