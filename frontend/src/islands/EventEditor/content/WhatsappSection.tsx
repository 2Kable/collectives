import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { TextInput, Textarea } from "@/components/ui/TextInput";
import { useId, useState } from "react";
import { Errors, type SectionProps, useFocusRequest } from "./common";

const IOS = /iPhone|iPad|iPod/;

/** Steps to create the group, as on the page of the event. */
function CreationSteps({ name, description }: { name: string; description: string }) {
  const id = useId();
  const [status, setStatus] = useState("");
  // On iOS, WhatsApp rejects https://wa.me/ without a phone number
  const ios = IOS.test(navigator.userAgent);
  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(message);
    } catch {
      setStatus("La copie a échoué : sélectionnez le texte et copiez-le.");
    }
  };
  return (
    <div className="ec-stack">
      <ol className="ec-steps">
        <li>
          <div className="ec-stack">
            <Field id={`${id}-name`} label="Copiez le nom du groupe">
              <TextInput value={name} readOnly />
            </Field>
            <div>
              <Button variant="secondary" onClick={() => copy(name, "Nom copié.")}>
                Copier le nom
              </Button>
            </div>
          </div>
        </li>
        <li>
          <div className="ec-stack">
            <span>Créez un nouveau groupe dans WhatsApp et collez-y le nom.</span>
            <p className="ec-help">
              Sur téléphone, WhatsApp propose d'abord d'ajouter des membres : passez à l'étape
              suivante sans en choisir, le groupe est créé quand même. Sur ordinateur, ce n'est pas
              toujours possible : créez alors le groupe depuis votre téléphone, ou ajoutez dès la
              création un premier participant.
            </p>
            <a
              className="ec-link"
              href={ios ? "whatsapp://" : "https://wa.me/"}
              target={ios ? undefined : "_blank"}
              rel="noopener noreferrer"
            >
              Ouvrir WhatsApp
            </a>
          </div>
        </li>
        <li>
          <div className="ec-stack">
            <Field id={`${id}-description`} label="Copiez la description du groupe (facultatif)">
              <Textarea rows={6} value={description} readOnly />
            </Field>
            <div>
              <Button variant="secondary" onClick={() => copy(description, "Description copiée.")}>
                Copier la description
              </Button>
            </div>
          </div>
        </li>
        <li>
          Dans les infos du groupe, choisissez « Inviter via un lien », copiez le lien et collez-le
          ci-dessus.
        </li>
      </ol>
      <output>{status}</output>
    </div>
  );
}

export default function WhatsappSection({ draft, onChange, props, showMissing }: SectionProps) {
  const id = useId();
  const focus = useFocusRequest();
  const [steps, setSteps] = useState(false);
  const { whatsappHelp } = props;
  const link = draft.whatsappLink;
  return (
    <div className="ec-stack">
      <Field
        id={`${id}-link`}
        label="Lien d'invitation du groupe"
        help="Seuls les inscrits voient ce lien."
      >
        <TextInput
          type="url"
          value={link}
          onChange={(whatsappLink) => onChange({ whatsappLink })}
          maxLength={255}
          placeholder="https://chat.whatsapp.com/…"
        />
      </Field>
      <Errors section="whatsapp" draft={draft} options={props.options} showMissing={showMissing} />
      {link && (
        <div>
          <Button
            variant="danger"
            icon={<i className="pi pi-trash" />}
            onClick={() => {
              focus(`${id}-link`);
              onChange({ whatsappLink: "" });
            }}
          >
            Retirer le lien
          </Button>
        </div>
      )}
      {!whatsappHelp && (
        <p className="ec-help">
          Le nom et la description à copier pour créer le groupe sont proposés une fois la sortie
          enregistrée.
        </p>
      )}
      {whatsappHelp && !link && (
        <div className="ec-box ec-stack">
          <button
            type="button"
            className="ec-disclosure"
            aria-expanded={steps}
            onClick={() => setSteps(!steps)}
          >
            <span
              className={steps ? "pi pi-chevron-down" : "pi pi-chevron-right"}
              aria-hidden="true"
            />
            Pas encore de groupe ? Le créer
          </button>
          {steps && (
            <CreationSteps
              name={whatsappHelp.groupName}
              description={whatsappHelp.groupDescription}
            />
          )}
        </div>
      )}
    </div>
  );
}
