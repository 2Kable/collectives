import { addDays, timeOf } from "@/islands/EventEditor/dates";
import { DEFAULT_END_TIME, DEFAULT_START_TIME } from "@/islands/EventEditor/state";
import { classNames } from "primereact/utils";
import { DateTimeField } from "./DateTimeField";
import type { ShellSectionProps } from "./types";

const DURATIONS = [
  { days: 0, label: "Journée" },
  { days: 1, label: "2 jours" },
  { days: 2, label: "3 jours" },
];

export default function DatesSection({ editor, props }: ShellSectionProps) {
  const { draft } = editor.state;
  const { start, end } = draft;
  // A copy starts with the times of its source, then keeps the chosen start time
  const { source } = props;
  const startTime = source ? timeOf(editor.state.lastStart ?? source.start) : DEFAULT_START_TIME;
  const endTime = source ? timeOf(source.end) : DEFAULT_END_TIME;

  const lasting = (days: number) =>
    start ? `${addDays(start, days)}T${end ? timeOf(end) : DEFAULT_END_TIME}` : null;

  return (
    <div className="ee-stack">
      <div className="ee-grid">
        <DateTimeField
          id="ee-start"
          label="Début (rendez-vous)"
          value={start}
          defaultTime={startTime}
          onChange={(value) => editor.dispatch({ type: "start", start: value })}
        />
        <DateTimeField
          id="ee-end"
          label="Fin"
          value={end}
          defaultTime={endTime}
          onChange={(value) => editor.dispatch({ type: "patch", patch: { end: value } })}
        />
      </div>
      {start && props.mode !== "edit" && (
        <fieldset className="ee-chips" aria-label="Durée">
          {DURATIONS.map(({ days, label }) => {
            const pressed = end?.slice(0, 10) === addDays(start, days);
            return (
              <button
                key={days}
                type="button"
                className={classNames("ee-chip", { "is-on": pressed })}
                aria-pressed={pressed}
                onClick={() => editor.dispatch({ type: "patch", patch: { end: lasting(days) } })}
              >
                {label}
              </button>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}
