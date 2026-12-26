import { ChoiceCard } from "@/components/ui/ChoiceCard";
import { Switch } from "@/components/ui/Switch";
import { VISIBILITIES } from "@/islands/EventEditor/summaries";
import type { EventDraft } from "@/types/eventEditor";
import type { ShellSectionProps } from "./types";

export default function VisibilitySection({ editor }: ShellSectionProps) {
  const { draft } = editor.state;
  const patch = (value: Partial<EventDraft>) => editor.dispatch({ type: "patch", patch: value });

  return (
    <div className="ee-stack">
      <fieldset className="ee-group">
        <legend>Qui voit la sortie ?</legend>
        {VISIBILITIES.map(({ value, label, help }) => (
          <ChoiceCard
            key={value}
            name="ee-visibility"
            value={value}
            checked={draft.visibility === value}
            onChange={() => patch({ visibility: value })}
            label={
              <>
                <strong>{label}</strong>
                <span className="ee-hint">{help}</span>
              </>
            }
          />
        ))}
      </fieldset>
      <Switch checked={draft.showAllBadges} onChange={(showAllBadges) => patch({ showAllBadges })}>
        Afficher toutes les spécialisations sur les icônes d'inscription
      </Switch>
    </div>
  );
}
