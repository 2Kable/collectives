import { saveEvent } from "@/api/eventEditor";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Sheet } from "@/components/ui/Sheet";
import { Adjust } from "@/islands/EventEditor/Adjust";
import { GUIDE_STEPS, Guide, REVIEW_STEP } from "@/islands/EventEditor/Guide";
import { StartScreen } from "@/islands/EventEditor/StartScreen";
import { cancellationText } from "@/islands/EventEditor/sections/StatusSection";
import { plural } from "@/islands/EventEditor/summaries";
import { type Editor, useEditor, useLeaveWarning } from "@/islands/EventEditor/useEditor";
import type { EventEditorProps, SectionKey } from "@/types/eventEditor";
import { type KeyboardEvent, useEffect, useState } from "react";
import "./EventEditor.scss";

/** Result of the last attempt to save. */
type Outcome = { kind: "unchanged" | "invalid" | "refused" } | { kind: "failed"; message: string };

/** What to say about it, as long as it still applies. */
function outcomeNotice(outcome: Outcome | null, editor: Editor) {
  const danger = (text: string) => ({ variant: "danger" as const, text });
  const count = editor.errors.length;
  switch (outcome?.kind) {
    case "unchanged":
      return editor.dirty
        ? null
        : { variant: "info" as const, text: "Aucun changement à enregistrer." };
    case "invalid":
      return count ? danger(`${plural(count, "point")} à corriger avant d'enregistrer.`) : null;
    case "refused":
      return editor.serverErrors.length ? danger("La sortie n'a pas été enregistrée.") : null;
    case "failed":
      return danger(outcome.message);
    default:
      return null;
  }
}

export default function EventEditorIsland(props: EventEditorProps) {
  const editor = useEditor(props);
  const { draft, baseline, photo } = editor.state;
  const [started, setStarted] = useState(props.mode !== "new");
  const [step, setStep] = useState(props.mode === "new" ? 0 : REVIEW_STEP);
  const [reached, setReached] = useState(step);
  // A duplicated event only lacks its date
  const [opened, setOpened] = useState<SectionKey | null>(
    props.mode === "duplicate" ? "dates" : null,
  );
  const [showMissing, setShowMissing] = useState(false);
  const [warned, setWarned] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  // Element to focus once rendered
  const [focusTarget, setFocusTarget] = useState<{ id: string } | null>(null);

  useLeaveWarning(editor.dirty && !savedUrl);

  useEffect(() => {
    if (savedUrl) {
      window.location.assign(savedUrl);
    }
  }, [savedUrl]);

  useEffect(() => {
    if (!focusTarget) {
      return;
    }
    const element = document.getElementById(focusTarget.id);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: "nearest" });
  }, [focusTarget]);

  const focus = (id: string) => setFocusTarget({ id });

  const goToStep = (next: number) => {
    setStarted(true);
    setStep(next);
    setReached((highest) => Math.max(highest, next));
    setOpened(null);
    setWarned(false);
    setShowMissing(false);
    setOutcome(null);
    focus("ee-heading");
  };

  const showStart = () => {
    setStarted(false);
    focus("ee-heading");
  };

  const toggle = (section: SectionKey) => {
    const closing = opened === section;
    setOpened(closing ? null : section);
    focus(closing ? `ee-open-${section}` : `ee-panel-${section}`);
  };

  /** Shows the review screen with `section` open, to tell what is wrong with it. */
  const showSection = (section: SectionKey) => {
    setStep(REVIEW_STEP);
    setReached(REVIEW_STEP);
    setOpened(section);
    focus(`ee-panel-${section}`);
  };

  const continueGuide = () => {
    const { sections } = GUIDE_STEPS[step];
    if (!warned && editor.errors.some((error) => sections.includes(error.section))) {
      setWarned(true);
      setShowMissing(true);
      return;
    }
    goToStep(step + 1);
  };

  const send = async () => {
    setConfirming(false);
    setSaving(true);
    setOutcome(null);
    const result = await saveEvent({
      url: props.urls.save,
      draft,
      photo,
      editSessionId: props.editSessionId,
      duplicateEventId: props.mode === "duplicate" ? (props.source?.id ?? null) : null,
    });
    if (result.kind === "saved") {
      // Stays disabled until the next page
      setSavedUrl(result.url);
      return;
    }
    setSaving(false);
    if (result.kind === "failed") {
      setOutcome({ kind: "failed", message: result.message });
      return;
    }
    editor.setServerErrors(result.errors);
    setOutcome({ kind: "refused" });
    showSection(result.errors[0].section);
  };

  const save = () => {
    if (props.mode === "edit" && !editor.dirty) {
      setOutcome({ kind: "unchanged" });
      return;
    }
    setShowMissing(true);
    if (editor.errors.length > 0) {
      setOutcome({ kind: "invalid" });
      showSection(editor.errors[0].section);
      return;
    }
    if (draft.status === "Cancelled" && baseline.status !== "Cancelled") {
      setConfirming(true);
      return;
    }
    send();
  };

  const closeOnEscape = (event: KeyboardEvent) => {
    const inDialog = (event.target as HTMLElement).closest("dialog");
    if (event.key === "Escape" && !event.defaultPrevented && !inDialog && opened) {
      toggle(opened);
    }
  };

  let saveLabel = draft.status === "Pending" ? "Enregistrer en attente" : "Publier";
  if (props.mode === "edit") {
    saveLabel = "Enregistrer";
  }
  const saveButton = (
    <Button block onClick={save} disabled={saving}>
      {saving ? "Enregistrement…" : saveLabel}
    </Button>
  );
  const notice = outcomeNotice(outcome, editor);
  const status = notice && (
    <Notice variant={notice.variant} live={notice.variant === "info" ? "status" : "alert"}>
      {notice.text}
    </Notice>
  );

  const screen = () => {
    if (!started) {
      return <StartScreen pastEvents={props.pastEvents} onFromScratch={() => goToStep(step)} />;
    }
    if (step < REVIEW_STEP) {
      return (
        <Guide
          key={step}
          editor={editor}
          props={props}
          step={step}
          reached={reached}
          showMissing={showMissing}
          warned={warned}
          onStep={goToStep}
          onContinue={continueGuide}
          onReuse={showStart}
        />
      );
    }
    return (
      <Adjust
        editor={editor}
        props={props}
        opened={opened}
        showMissing={showMissing}
        onToggle={toggle}
        onBackToGuide={props.mode === "new" ? () => goToStep(REVIEW_STEP - 1) : undefined}
        onChangeModel={props.mode === "new" && props.pastEvents.length > 0 ? showStart : undefined}
        saveButton={saveButton}
        status={status}
      />
    );
  };

  return (
    <div className="event-editor" onKeyDown={closeOnEscape}>
      {screen()}
      {confirming && (
        <Sheet
          id="ee-confirm-cancel"
          title="Annuler la sortie ?"
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Revenir
              </Button>
              <Button variant="destructive" onClick={send}>
                Annuler la sortie
              </Button>
            </>
          }
        >
          <p>{cancellationText(props.registeredCount)}</p>
          {props.hasPayments && (
            <p>
              Les paiements ne sont pas remboursés automatiquement : faites-le depuis la page de la
              sortie.
            </p>
          )}
        </Sheet>
      )}
    </div>
  );
}
