import type { ErrorComponentProps } from "@tanstack/react-router";
import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** The storefront's quiet, editorial message block (empty, error and gate states). */
export function QuietState({
  icon,
  eyebrow,
  title,
  emphasis,
  description,
  children,
  titleId = "quiet-title",
}: {
  icon?: ReactNode;
  eyebrow: string;
  title: string;
  emphasis: string;
  description?: string;
  children?: ReactNode;
  titleId?: string;
}) {
  return (
    <section className="quiet-empty" aria-labelledby={titleId}>
      {icon && <div className="quiet-icon">{icon}</div>}
      <p className="eyebrow">{eyebrow}</p>
      <h1 id={titleId}>{title}<br /><em>{emphasis}</em></h1>
      {description && <p className="quiet-description">{description}</p>}
      {children}
    </section>
  );
}

export function LoadingLine({ label = "Loading" }: { label?: string }) {
  return (
    <div className="loading-line" role="status" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  );
}

/** Route-level error state: the store could not be reached. Offers a retry, never fake data. */
export function StoreErrorState({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="inner-page quiet-page">
      <div className="page-kicker"><span>A SMALL INTERRUPTION</span><span>FIRST ASSIGNMENT</span></div>
      <QuietState
        eyebrow="We couldn’t reach the shelf"
        title="Something"
        emphasis="didn’t load."
        description="The store didn’t respond just now. Nothing was changed. Please try again in a moment."
      >
        <button
          type="button"
          className="button-primary"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Try again
        </button>
      </QuietState>
    </main>
  );
}
