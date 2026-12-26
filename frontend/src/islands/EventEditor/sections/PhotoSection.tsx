import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { useEffect, useRef, useState } from "react";
import type { ShellSectionProps } from "./types";

export default function PhotoSection({ editor, props }: ShellSectionProps) {
  const { photo, draft } = editor.state;
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // The limit of the server, shared by all uploads
  const maxBytes = props.options.maxDocumentBytes;
  const megabytes = (maxBytes / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  const shown = preview ?? (draft.removePhoto ? null : props.photoUrl);

  const choose = (file: File | undefined) => {
    setTooBig(Boolean(file && file.size > maxBytes));
    if (file && file.size <= maxBytes) {
      editor.dispatch({ type: "photo", photo: file, remove: false });
    }
  };

  return (
    <div className="ee-stack">
      {shown && <img className="ee-photo" src={shown} alt="Couverture de la sortie" />}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Photo"
        className="visually-hidden"
        tabIndex={-1}
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <div className="ee-row">
        <Button
          variant="secondary"
          icon={<i className="pi pi-image" />}
          onClick={() => inputRef.current?.click()}
        >
          {shown ? "Changer de photo" : "Choisir une photo"}
        </Button>
        {shown && (
          <Button
            variant="text"
            icon={<i className="pi pi-trash" />}
            onClick={() =>
              editor.dispatch({ type: "photo", photo: null, remove: Boolean(props.photoUrl) })
            }
          >
            Retirer
          </Button>
        )}
      </div>
      <p className="ee-hint">
        Libre de droits ou dont vous avez les droits, {megabytes} Mo maximum. Elle est affichée en
        entier.
      </p>
      {tooBig && (
        <Notice variant="danger" live="alert">
          Cette photo dépasse {megabytes} Mo.
        </Notice>
      )}
    </div>
  );
}
