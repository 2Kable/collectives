import { Notice } from "@/components/ui/Notice";
import { RestrictionsEditor } from "./RestrictionsEditor";
import { Errors, type SectionProps } from "./common";

export default function RestrictionsSection({ draft, onChange, props, showMissing }: SectionProps) {
  const type = props.options.types.find((t) => t.id === draft.eventTypeId);
  return (
    <div className="ec-stack">
      {type && type.licenseTypes.length > 0 && (
        <Notice icon={<i className="pi pi-info-circle" />}>
          Le type « {type.name} » est déjà réservé aux licences {type.licenseTypes.join(", ")}.
        </Notice>
      )}
      <RestrictionsEditor
        conditions={draft.restrictions}
        onChange={(restrictions) => onChange({ restrictions })}
        options={props.options}
        eventSearchUrl={props.urls.eventSearch}
        eventId={props.eventId}
        draft={draft}
      />
      <p className="ec-help">
        L'encadrant peut toujours inscrire quelqu'un qui ne remplit pas ces conditions.
      </p>
      <Errors
        section="restrictions"
        draft={draft}
        options={props.options}
        showMissing={showMissing}
      />
    </div>
  );
}
