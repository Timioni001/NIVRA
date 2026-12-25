/** The NIVRA mark: one line that becomes three. It takes the current text colour. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 16h25M9 16c6 0 5.5-9.5 12-9.5h7.5M9 16c6 0 5.5 9.5 12 9.5h7.5" />
    </svg>
  );
}
