import { DatePicker } from "@/components/ui/DatePicker";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { formatDay, frenchTime, parseDay, timeOf } from "@/islands/EventEditor/dates";
import type { LocalDateTime } from "@/types/eventEditor";

const STEP_MINUTES = 15;
const MIN_YEAR = 2000;

const TIMES = Array.from({ length: (24 * 60) / STEP_MINUTES }, (_, index) => {
  const minutes = index * STEP_MINUTES;
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  return `${hours}:${String(minutes % 60).padStart(2, "0")}`;
});

interface DateTimeFieldProps {
  id: string;
  label: string;
  value: LocalDateTime | null;
  /** Time given to a date chosen first. */
  defaultTime: string;
  onChange: (value: LocalDateTime | null) => void;
}

export function DateTimeField({ id, label, value, defaultTime, onChange }: DateTimeFieldProps) {
  const time = value ? timeOf(value) : defaultTime;
  // A saved time may be off the step
  const times = TIMES.includes(time) ? TIMES : [...TIMES, time].sort();

  const chooseDate = (date: Date | null) => {
    if (!date) {
      onChange(null);
      return;
    }
    // A year being typed is not a date yet
    if (date.getFullYear() >= MIN_YEAR) {
      onChange(`${formatDay(date)}T${time}`);
    }
  };

  return (
    <div className="ee-datetime">
      <Field id={id} label={label}>
        <DatePicker
          value={value ? parseDay(value) : null}
          onChange={chooseDate}
          placeholder="jj/mm/aaaa"
        />
      </Field>
      <div className="ee-datetime__time">
        <Select
          id={`${id}-time`}
          aria-label={`Heure : ${label}`}
          options={times.map((item) => ({ value: item, label: frenchTime(`0000-00-00T${item}`) }))}
          value={time}
          disabled={!value}
          onChange={(next) => value && onChange(`${value.slice(0, 10)}T${next}`)}
        />
      </div>
    </div>
  );
}
