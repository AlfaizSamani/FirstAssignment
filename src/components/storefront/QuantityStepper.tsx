import { Minus, Plus } from "lucide-react";

export function QuantityStepper({
  value,
  min = 1,
  max,
  disabled = false,
  label,
  onChange,
}: {
  value: number;
  min?: number;
  max: number;
  disabled?: boolean;
  label: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="quantity-stepper" role="group" aria-label={label}>
      <button type="button" aria-label="Decrease quantity" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <Minus size={13} aria-hidden="true" />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="Increase quantity" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={13} aria-hidden="true" />
      </button>
    </div>
  );
}
