/** The app's mark: a calendar page with a check, in a rounded square. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14b8a6" />
          <stop offset="1" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-g)" />
      <rect x="8" y="9.5" width="16" height="14" rx="3" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M8 14h16M12 7.5v4M20 7.5v4" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.8 18.6l2.2 2.1 4.2-4.2" fill="none" stroke="#fde68a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
