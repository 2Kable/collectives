import { type LeaderSearch, MIN_LEADER_QUERY, searchEditorLeaders } from "@/api/eventEditor";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { TextInput } from "@/components/ui/TextInput";
import { allowedActivities, isMultiActivity } from "@/islands/EventEditor/rules";
import type { Leader } from "@/types/eventEditor";
import { useEffect, useRef, useState } from "react";
import type { ShellSectionProps } from "./types";

const SEARCH_DEBOUNCE_MS = 300;

interface SearchProps {
  url: string;
  filters: Omit<LeaderSearch, "query">;
  describe: (leader: Leader) => string;
  onAdd: (leader: Leader) => void;
}

function LeaderPicker({ url, filters, describe, onAdd }: SearchProps) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Leader[] | null>(null);
  const [failed, setFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.querySelector("input")?.focus();
  }, []);

  // A string, so that the search only starts again when a filter changes
  const filterKey = JSON.stringify(filters);

  useEffect(() => {
    setFound(null);
    setFailed(false);
    const text = query.trim();
    if (text.length < MIN_LEADER_QUERY) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      searchEditorLeaders(url, { ...JSON.parse(filterKey), query: text })
        .then((leaders) => active && setFound(leaders))
        .catch(() => active && setFailed(true));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [url, query, filterKey]);

  const results = found?.filter((leader) => !filters.excludedIds.includes(leader.id));

  return (
    <div ref={boxRef} className="ee-box">
      <Field id="ee-leader-search" label="Rechercher un encadrant">
        <TextInput
          value={query}
          onChange={setQuery}
          placeholder="Nom ou prénom"
          autoComplete="off"
        />
      </Field>
      <div aria-live="polite">
        {failed && <p className="ee-hint">La recherche a échoué. Réessayez.</p>}
        {results?.length === 0 && <p className="ee-hint">Aucun encadrant à ce nom.</p>}
        {results?.map((leader) => (
          <div key={leader.id} className="ee-person">
            <img src={leader.avatarUrl} alt="" />
            <div className="ee-person__name">
              <strong>{leader.name}</strong>
              <span className="ee-hint">{describe(leader)}</span>
            </div>
            <Button variant="secondary" onClick={() => onAdd(leader)}>
              Ajouter
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LeadersSection({ editor, props }: ShellSectionProps) {
  const { draft } = editor.state;
  const { options } = props;
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLDivElement>(null);
  const focusAdd = useRef(false);
  const patch = (value: Partial<typeof draft>) => editor.dispatch({ type: "patch", patch: value });

  // The row that had the focus is gone: go to the "add" button
  useEffect(() => {
    if (focusAdd.current) {
      focusAdd.current = false;
      addRef.current?.querySelector("button")?.focus();
    }
  });

  // With one activity, only those who lead it, or one of the possible ones
  let searched = draft.activityIds;
  if (isMultiActivity(draft, options)) {
    searched = [];
  } else if (searched.length === 0) {
    searched = allowedActivities(draft, options).map((activity) => activity.id);
  }
  const filters = {
    eventTypeId: draft.eventTypeId,
    activityIds: searched,
    excludedIds: draft.leaders.map((leader) => leader.id),
  };

  const describe = (leader: Leader) => {
    const allowed = allowedActivities({ ...draft, leaders: [leader] }, options);
    const missing = options.activities.find(
      (activity) => draft.activityIds.includes(activity.id) && !allowed.includes(activity),
    );
    if (missing && !isMultiActivity(draft, options)) {
      return `N'encadre pas : ${missing.name.toLowerCase()}`;
    }
    return allowed
      .slice(0, 3)
      .map((activity) => activity.name)
      .join(", ");
  };

  return (
    <div className="ee-stack">
      <ul className="ee-box ee-people">
        {draft.leaders.map((leader) => {
          const main = leader.id === draft.mainLeaderId;
          return (
            <li key={leader.id} className="ee-person">
              <img src={leader.avatarUrl} alt="" />
              <div className="ee-person__name">
                <strong>{leader.name}</strong>
                <span className="ee-hint">{main ? "Responsable de la sortie" : "Encadrant"}</span>
              </div>
              {main && <Badge variant="info">Responsable</Badge>}
              {!main && (
                <Button
                  variant="text"
                  aria-label={`Nommer ${leader.name} responsable`}
                  onClick={() => patch({ mainLeaderId: leader.id })}
                >
                  Nommer responsable
                </Button>
              )}
              {!main && (
                <IconButton
                  icon="pi pi-times"
                  label={`Retirer ${leader.name}`}
                  onClick={() => {
                    focusAdd.current = true;
                    patch({ leaders: draft.leaders.filter((other) => other.id !== leader.id) });
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {adding ? (
        <LeaderPicker
          url={props.urls.leaderSearch}
          filters={filters}
          describe={describe}
          onAdd={(leader) => {
            focusAdd.current = true;
            setAdding(false);
            patch({ leaders: [...draft.leaders, leader] });
          }}
        />
      ) : (
        <div ref={addRef}>
          <Button
            variant="secondary"
            icon={<i className="pi pi-plus" />}
            onClick={() => setAdding(true)}
          >
            Ajouter un encadrant
          </Button>
        </div>
      )}
    </div>
  );
}
