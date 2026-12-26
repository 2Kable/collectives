/** Pieces shared by the content sections. */
import { apiClient } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Switch } from "@/components/ui/Switch";
import { TextInput } from "@/components/ui/TextInput";
import type { EditorOptions, EventDraft, EventEditorProps, SectionKey } from "@/types/eventEditor";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { contentIssues } from "./checks";
import "./content.scss";
import { frenchDate } from "./dates";

export interface SectionProps {
  draft: EventDraft;
  onChange: (patch: Partial<EventDraft>) => void;
  props: EventEditorProps;
  showMissing: boolean;
}

export function Errors({
  section,
  draft,
  options,
  showMissing,
}: {
  section: SectionKey;
  draft: EventDraft;
  options: EditorOptions;
  showMissing: boolean;
}) {
  return contentIssues(draft, options)
    .filter((issue) => issue.section === section && (showMissing || !issue.missing))
    .map((issue) => (
      <Notice key={issue.message} variant="danger">
        {issue.message}
      </Notice>
    ));
}

/** Moves the focus to the element of this id, once it is rendered. */
export function useFocusRequest(): (id: string) => void {
  const target = useRef("");
  useEffect(() => {
    if (target.current) {
      document.getElementById(target.current)?.focus();
      target.current = "";
    }
  });
  return (id) => {
    target.current = id;
  };
}

/** A choice toggled in a group of pills. */
export function Pill({
  pressed,
  onClick,
  children,
  id,
}: {
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
  id?: string;
}) {
  return (
    <button type="button" id={id} className="ec-pill" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

export interface FoundEvent {
  id: number;
  title: string;
  start: string;
}

const SEARCH_DELAY_MS = 300;

/** Searches events by title; choosing one calls `onPick`. */
export function EventSearch({
  url,
  label,
  excludedId,
  activityIds,
  onPick,
}: {
  url: string;
  label: string;
  excludedId: number | null;
  /** Activities whose events are listed first. */
  activityIds: number[];
  onPick: (event: FoundEvent) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const ids = activityIds.join();

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setFound(null);
    if (!query.trim()) {
      return;
    }
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: query.trim() });
      if (excludedId !== null) {
        params.set("eid", String(excludedId));
      }
      for (const activityId of ids ? ids.split(",") : []) {
        params.append("aid", activityId);
      }
      apiClient
        .get<FoundEvent[]>(url, { params, signal: controller.signal })
        .then((response) => setFound(response.data))
        .catch(() => !controller.signal.aborted && setFailed(true));
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, url, excludedId, ids]);

  return (
    <div className="ec-stack">
      <Field id={id} label={label}>
        <TextInput
          value={query}
          onChange={setQuery}
          placeholder="Titre ou ID…"
          autoComplete="off"
        />
      </Field>
      <output className="ec-help">
        {failed && "La recherche a échoué. Réessayez."}
        {found?.length === 0 && "Aucune sortie trouvée."}
        {Boolean(found?.length) && `${found?.length} sortie(s) trouvée(s).`}
      </output>
      {Boolean(found?.length) && (
        <ul className="ec-results">
          {found?.map((event) => (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(event);
                  setQuery("");
                }}
              >
                <strong>{event.title}</strong>
                <span className="ec-help">{frenchDate(event.start)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type EventContent = Pick<EventDraft, "items" | "questions"> & { start: string };

/** Panel copying the prices or the questions of another event. */
export function CopyFromEvent({
  urls,
  eventId,
  activityIds,
  replaceLabel,
  onCopy,
}: {
  urls: EventEditorProps["urls"];
  eventId: number | null;
  activityIds: number[];
  replaceLabel: string;
  /** Returns the message to announce. */
  onCopy: (content: EventContent, replace: boolean) => string;
}) {
  const [source, setSource] = useState<FoundEvent | null>(null);
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const copy = async (event: FoundEvent) => {
    setBusy(true);
    try {
      const url = urls.eventContent.replace("{id}", String(event.id));
      const { data } = await apiClient.get<EventContent>(url);
      setMessage(onCopy(data, replace));
      setSource(null);
    } catch {
      setMessage("La copie a échoué. Réessayez.");
    }
    setBusy(false);
  };

  return (
    <div className="ec-box ec-stack">
      <EventSearch
        url={urls.eventSearch}
        label="Sortie à copier"
        excludedId={eventId}
        activityIds={activityIds}
        onPick={(event) => {
          setSource(event);
          setMessage("");
        }}
      />
      {source && (
        <p>
          Sortie choisie : <strong>{source.title}</strong> ({frenchDate(source.start)})
        </p>
      )}
      <Switch checked={replace} onChange={setReplace}>
        {replaceLabel}
      </Switch>
      <div>
        <Button
          variant="secondary"
          icon={<i className="pi pi-copy" />}
          disabled={!source || busy}
          onClick={() => source && copy(source)}
        >
          Copier
        </Button>
      </div>
      <output>{message}</output>
    </div>
  );
}
