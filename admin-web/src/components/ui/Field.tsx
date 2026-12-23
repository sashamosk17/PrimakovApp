import { cloneElement, useId, type ReactElement, type ReactNode } from "react";

type FieldProps = { label: ReactNode; children: ReactElement<{ id?: string }> };

export function Field({ label, children }: FieldProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}
