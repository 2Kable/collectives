import { Switch } from "@/components/ui/Switch";
import {
  allowedActivities,
  allowedTypes,
  eventType,
  isMultiActivity,
  requiresActivity,
} from "@/islands/EventEditor/rules";
import { Tile } from "./Tile";
import type { ShellSectionProps } from "./types";

export default function ActivitySection({ editor, props }: ShellSectionProps) {
  const { options } = props;
  const { draft, baseline } = editor.state;
  const patch = (value: Partial<typeof draft>) => editor.dispatch({ type: "patch", patch: value });

  const needed = requiresActivity(draft, options);
  const multi = isMultiActivity(draft, options);
  const allowed = allowedActivities(draft, options, props.mode === "edit" ? baseline : undefined);
  // A chosen activity stays listed so that it can be removed
  const activities = options.activities.filter(
    (activity) => allowed.includes(activity) || draft.activityIds.includes(activity.id),
  );
  const onlyOne = (ids: number[]) => ids.slice(0, 1);

  const chooseType = (eventTypeId: number) => {
    const next = { ...draft, eventTypeId };
    patch({
      eventTypeId,
      activityIds: isMultiActivity(next, options) ? draft.activityIds : onlyOne(draft.activityIds),
    });
  };

  const toggleActivity = (id: number) => {
    if (draft.activityIds.includes(id)) {
      patch({ activityIds: draft.activityIds.filter((other) => other !== id) });
      return;
    }
    patch({ activityIds: multi ? [...draft.activityIds, id] : [id] });
  };

  return (
    <div className="ee-stack">
      <fieldset className="ee-group">
        <legend>Type d'événement</legend>
        <div className="ee-tiles">
          {allowedTypes(draft, options, baseline.eventTypeId).map((type) => (
            <Tile
              key={type.id}
              icon={type.iconUrl}
              label={type.name}
              pressed={type.id === draft.eventTypeId}
              onClick={() => chooseType(type.id)}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className="ee-group">
        <legend>Activité</legend>
        {needed ? (
          <>
            <Switch
              checked={draft.multiActivities}
              onChange={(multiActivities) =>
                patch({
                  multiActivities,
                  activityIds: multiActivities ? draft.activityIds : onlyOne(draft.activityIds),
                })
              }
            >
              Plusieurs activités
            </Switch>
            <p className="ee-hint">Par exemple un séjour ski de randonnée et alpinisme.</p>
          </>
        ) : (
          <p className="ee-hint">
            Facultatif pour le type « {eventType(draft, options)?.name} ». Vous pouvez en choisir
            plusieurs.
          </p>
        )}
        <div className="ee-tiles">
          {activities.map((activity) => (
            <Tile
              key={activity.id}
              icon={activity.iconUrl}
              label={activity.name}
              pressed={draft.activityIds.includes(activity.id)}
              onClick={() => toggleActivity(activity.id)}
            />
          ))}
        </div>
        {activities.length === 0 && (
          <p className="ee-hint">Aucune activité commune à tous les encadrants.</p>
        )}
        {allowed.length < options.activities.length && (
          <p className="ee-hint">
            {multi
              ? "Seules les activités qu'au moins un encadrant peut encadrer sont proposées."
              : "Seules les activités que tous les encadrants peuvent encadrer sont proposées."}
          </p>
        )}
      </fieldset>
    </div>
  );
}
