import { Field } from "@/components/ui/Field";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Switch } from "@/components/ui/Switch";
import type { ShellSectionProps } from "./types";

interface PlacesProps extends ShellSectionProps {
  /** Without online registration, only the total is asked. */
  online?: boolean;
}

export default function PlacesSection({ editor, online = true }: PlacesProps) {
  const { draft } = editor.state;
  const patch = (value: Partial<typeof draft>) => editor.dispatch({ type: "patch", patch: value });

  return (
    <div className="ee-stack">
      <div className="ee-grid ee-grid--narrow">
        <Field id="ee-slots" label="Places au total">
          <NumberStepper value={draft.numSlots} onChange={(numSlots) => patch({ numSlots })} />
        </Field>
        {online && (
          <>
            <Field
              id="ee-online-slots"
              label="Places en ligne"
              help="0 : l'encadrant inscrit lui-même."
            >
              <NumberStepper
                value={draft.numOnlineSlots}
                onChange={(numOnlineSlots) => patch({ numOnlineSlots })}
              />
            </Field>
            <Field id="ee-waiting" label="Liste d'attente" help="0 : pas de liste.">
              <NumberStepper
                value={draft.numWaitingList}
                onChange={(numWaitingList) => patch({ numWaitingList })}
              />
            </Field>
          </>
        )}
      </div>
      <Switch
        checked={draft.includeLeadersInCounts}
        onChange={(includeLeadersInCounts) => patch({ includeLeadersInCounts })}
      >
        Compter les encadrants dans les places
      </Switch>
      {online && (
        <p className="ee-hint">
          Avant la fermeture, une place libérée est donnée automatiquement au premier de la liste
          d'attente. Ensuite, l'encadrant choisit.
        </p>
      )}
    </div>
  );
}
