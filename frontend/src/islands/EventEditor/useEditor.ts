import type { SaveError } from "@/api/eventEditor";
import { contentErrors } from "@/islands/EventEditor/content/checks";
import { type EditorError, shellErrors, shownSections } from "@/islands/EventEditor/rules";
import {
  type EditorAction,
  SECTION_FIELDS,
  changedSections,
  editorReducer,
  initialState,
} from "@/islands/EventEditor/state";
import type { EventDraft, EventEditorProps, SectionKey } from "@/types/eventEditor";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";

/** Sections whose server error no longer applies once `action` is done. */
function touchedSections(action: EditorAction): SectionKey[] {
  if (action.type === "start") {
    return ["dates", "registration", "leaders", "prices"];
  }
  if (action.type === "photo") {
    return ["photo"];
  }
  if (action.type === "undo") {
    return [action.section];
  }
  const fields = Object.keys(action.patch) as (keyof EventDraft)[];
  return (Object.keys(SECTION_FIELDS) as SectionKey[]).filter((section) =>
    SECTION_FIELDS[section].some((field) => fields.includes(field)),
  );
}

/** The draft being edited, its checks and what changed. */
export function useEditor(props: EventEditorProps) {
  const [state, dispatchState] = useReducer(editorReducer, props, initialState);
  const [serverErrors, setServerErrors] = useState<SaveError[]>([]);
  const { draft, photo } = state;

  const dispatch = useCallback((action: EditorAction) => {
    const touched = touchedSections(action);
    setServerErrors((errors) => errors.filter((error) => !touched.includes(error.section)));
    dispatchState(action);
  }, []);

  const saved = props.mode === "edit" ? props.draft : undefined;
  // A section that is not shown cannot block saving
  const errors: EditorError[] = useMemo(() => {
    const all = [
      ...shellErrors(draft, props.options, saved),
      ...contentErrors(draft, props.options),
    ];
    const shown = shownSections(
      props.options,
      all.map((error) => error.section),
    );
    return all.filter((error) => shown.includes(error.section));
  }, [draft, props.options, saved]);
  const changes = useMemo(() => changedSections(state), [state]);
  const dirty = Boolean(photo) || JSON.stringify(draft) !== JSON.stringify(props.draft);
  const hasPhoto = Boolean(photo) || (Boolean(props.photoUrl) && !draft.removePhoto);

  return { state, dispatch, errors, serverErrors, setServerErrors, changes, dirty, hasPhoto };
}

export type Editor = ReturnType<typeof useEditor>;

/** Warns before leaving the page while something is not saved. */
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}
