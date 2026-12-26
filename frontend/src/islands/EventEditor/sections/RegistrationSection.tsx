import { Notice } from "@/components/ui/Notice";
import { DateTimeField } from "./DateTimeField";
import type { ShellSectionProps } from "./types";

export default function RegistrationSection({ editor }: ShellSectionProps) {
  const { draft } = editor.state;

  if (!draft.numOnlineSlots && !draft.numWaitingList) {
    return (
      <Notice icon={<i className="pi pi-info-circle" />}>
        Sans place en ligne ni liste d'attente, il n'y a pas de dates d'inscription à régler.
      </Notice>
    );
  }
  if (!draft.start) {
    return (
      <Notice icon={<i className="pi pi-info-circle" />}>
        Les inscriptions ouvriront 7 jours avant à 7h et fermeront la veille à 18h. Choisissez la
        date de la sortie pour les régler.
      </Notice>
    );
  }
  return (
    <div className="ee-grid">
      <DateTimeField
        id="ee-open"
        label="Ouverture"
        value={draft.registrationOpen}
        defaultTime="07:00"
        onChange={(registrationOpen) =>
          editor.dispatch({ type: "registration", patch: { registrationOpen } })
        }
      />
      <DateTimeField
        id="ee-close"
        label="Fermeture"
        value={draft.registrationClose}
        defaultTime="18:00"
        onChange={(registrationClose) =>
          editor.dispatch({ type: "registration", patch: { registrationClose } })
        }
      />
    </div>
  );
}
