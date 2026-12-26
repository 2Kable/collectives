import { classNames } from "primereact/utils";

interface TileProps {
  icon: string;
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** A choice shown with its logo. */
export function Tile({ icon, label, pressed, disabled, onClick }: TileProps) {
  return (
    <button
      type="button"
      className={classNames("ee-tile", { "is-on": pressed })}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <img src={icon} alt="" />
      <span>{label}</span>
    </button>
  );
}
