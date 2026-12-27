function Stone() {
  return (
    <>
      {/* The stone: table, crown and pavilion facets. */}
      <path d="M5 8h8l4 5-8 9-8-9z" fill="var(--color-purple-600)" />
      <path d="M5 8h8l-2 5H7z" fill="var(--color-purple-300)" />
      <path d="M5 8l2 5H1zM13 8l4 5h-6z" fill="var(--color-purple-500)" />
      <path d="M7 13h4l-2 9z" fill="var(--color-purple-400)" />
      <path d="M11 13h6l-8 9z" fill="var(--color-purple-800)" />
    </>
  );
}

/** A cut amethyst with a small gear in its upper right corner. */
export function AmethystSettingsIcon({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <Stone />
      <g fill="none" stroke="var(--color-purple-200)" strokeWidth="1.6">
        <circle cx="18" cy="6" r="2.6" />
        <path d="M18 .8v2.4M18 8.8v2.4M12.8 6h2.4M20.8 6h2.4M14.3 2.3 16 4M20 8l1.7 1.7M21.7 2.3 20 4M16 8l-1.7 1.7" />
      </g>
    </svg>
  );
}

/** The cut amethyst alone. */
export function AmethystIcon({ className }: { readonly className?: string }) {
  return (
    <svg viewBox="0 3 18 20" aria-hidden className={className}>
      <Stone />
    </svg>
  );
}
