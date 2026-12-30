import type { InputHTMLAttributes, ReactNode } from "react";

/** Labelled text input in the storefront's form style, with an inline error message. */
export function Field({
  label,
  error,
  hint,
  id,
  className,
  ...input
}: { label: string; error?: string | undefined; hint?: string; id: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={`field${error ? " field-invalid" : ""}${className ? ` ${className}` : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} {...input} />
      {error ? <p className="field-error" id={`${id}-error`}>{error}</p> : hint ? <p className="field-hint" id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}

export function FormNotice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  return (
    <div className={`form-notice form-notice-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span className="status-dot" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
