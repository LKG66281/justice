interface JusticeLogoMarkProps {
  className?: string;
}

/**
 * Minimal vinyl/audio disc paired with an abstract twin horn/flame silhouette.
 * Designed to stay crisp from 16px favicons up to full display sizes.
 */
export function JusticeLogoMark({ className = 'h-6 w-6' }: JusticeLogoMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M15.4 29.4 C11.4 21.8 10.6 13.0 15.2 6.8 C15.8 12.5 20.0 16.8 26.8 18.8 C22.5 20.6 18.4 24.4 15.4 29.4 Z"
        fill="var(--accent-color)"
      />
      <path
        d="M48.6 29.4 C52.6 21.8 53.4 13.0 48.8 6.8 C48.2 12.5 44.0 16.8 37.2 18.8 C41.5 20.6 45.6 24.4 48.6 29.4 Z"
        fill="#E34855"
      />
      <circle cx="32" cy="36" r="18" stroke="#F4F1F2" strokeWidth="4.5" />
      <path
        d="M21.5 44.5 A13.5 13.5 0 0 0 42.5 44.5"
        stroke="var(--accent-soft)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="32" cy="36" r="5.5" fill="#E34855" />
      <circle cx="32" cy="36" r="1.9" fill="#09090C" />
    </svg>
  );
}

interface JusticeLogoProps {
  markClassName?: string;
  wordmarkClassName?: string;
  showWordmark?: boolean;
}

export function JusticeLogo({
  markClassName = 'h-6 w-6 shrink-0',
  wordmarkClassName = 'font-display text-lg font-semibold tracking-[0.12em] text-[#F4F1F2]',
  showWordmark = true,
}: JusticeLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <JusticeLogoMark className={markClassName} />
      {showWordmark && <span className={wordmarkClassName}>JUSTICE</span>}
    </span>
  );
}
