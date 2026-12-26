import "./ui.scss";
import { useFieldControl } from "./Field";

interface NumberStepperProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
}

/** A small whole number, typed or changed one by one. */
export function NumberStepper({ id, value, onChange, min = 0 }: NumberStepperProps) {
  const control = useFieldControl({ id });
  const set = (next: number) => onChange(Math.max(min, next));
  return (
    <div className="ui-stepper">
      <button
        type="button"
        aria-label="Moins"
        disabled={value <= min}
        onClick={() => set(value - 1)}
      >
        <span className="pi pi-minus" aria-hidden="true" />
      </button>
      <input
        {...control}
        inputMode="numeric"
        value={value}
        onChange={(event) => set(Number.parseInt(event.target.value, 10) || 0)}
      />
      <button type="button" aria-label="Plus" onClick={() => set(value + 1)}>
        <span className="pi pi-plus" aria-hidden="true" />
      </button>
    </div>
  );
}
