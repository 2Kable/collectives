import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { TextInput } from "@/components/ui/TextInput";
import { frenchDate } from "@/islands/EventEditor/dates";
import type { PastEvent } from "@/types/eventEditor";
import { useState } from "react";

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

interface StartScreenProps {
  pastEvents: PastEvent[];
  onFromScratch: () => void;
}

/** New event: copy a past one, or start from zero. */
export function StartScreen({ pastEvents, onFromScratch }: StartScreenProps) {
  const [query, setQuery] = useState("");
  const found = pastEvents.filter((event) =>
    normalize(`${event.title} ${event.activityName ?? ""}`).includes(normalize(query)),
  );

  return (
    <div className="ee-start">
      <h1 id="ee-heading" tabIndex={-1}>
        Nouvelle sortie
      </h1>
      <Button variant="secondary" icon={<i className="pi pi-plus" />} onClick={onFromScratch}>
        Partir de zéro
      </Button>
      {pastEvents.length > 0 && (
        <>
          <p className="ee-lead">
            Repartez d'une sortie : il ne reste souvent que la date à changer.
          </p>
          <Field id="ee-past-search" label="Chercher une sortie">
            <TextInput
              value={query}
              onChange={setQuery}
              placeholder="Titre ou activité"
              clearable
            />
          </Field>
          <ul className="ee-card ee-past" aria-live="polite">
            {found.map((event) => (
              <li key={event.id}>
                <a href={event.duplicateUrl}>
                  {event.activityIconUrl && <img src={event.activityIconUrl} alt="" />}
                  <span>
                    <strong>{event.title}</strong>
                    <span className="ee-hint">{frenchDate(event.start, true)}</span>
                  </span>
                  <span className="pi pi-chevron-right" aria-hidden="true" />
                </a>
              </li>
            ))}
            {found.length === 0 && <li className="ee-past__none">Aucune sortie trouvée.</li>}
          </ul>
        </>
      )}
    </div>
  );
}
