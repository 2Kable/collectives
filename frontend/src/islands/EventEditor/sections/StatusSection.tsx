import { ChoiceCard } from "@/components/ui/ChoiceCard";
import { Notice } from "@/components/ui/Notice";
import { STATUSES } from "@/islands/EventEditor/summaries";
import type { ShellSectionProps } from "./types";

/** What happens to the registered members when the event is cancelled. */
export function cancellationText(registeredCount: number): string {
  if (registeredCount === 0) {
    return "Personne n'est encore inscrit.";
  }
  const verb = registeredCount > 1 ? "inscrits recevront" : "inscrit recevra";
  return `${registeredCount} ${verb} un e-mail d'annulation.`;
}

export default function StatusSection({ editor, props }: ShellSectionProps) {
  const { draft, baseline } = editor.state;
  // A new event cannot be created already cancelled
  const statuses = STATUSES.filter(({ value }) => props.mode === "edit" || value !== "Cancelled");

  return (
    <div className="ee-stack">
      <fieldset className="ee-group" aria-label="Statut">
        {statuses.map(({ value, label, help }) => {
          const refused = value === "Pending" && props.hasPayments;
          return (
            <ChoiceCard
              key={value}
              name="ee-status"
              value={value}
              checked={draft.status === value}
              disabled={refused}
              onChange={() => editor.dispatch({ type: "patch", patch: { status: value } })}
              label={
                <>
                  <strong>{label}</strong>
                  <span className="ee-hint">
                    {refused ? "Impossible : des paiements ont déjà été faits." : help}
                  </span>
                </>
              }
            />
          );
        })}
      </fieldset>
      {draft.status === "Cancelled" && baseline.status !== "Cancelled" && (
        <Notice variant="danger" icon={<i className="pi pi-exclamation-triangle" />}>
          {cancellationText(props.registeredCount)}
        </Notice>
      )}
    </div>
  );
}
