// The badge of a map he has won: five stars under fire.
export function Badge({ name, className }: { name: string; className: string }) {
  return (
    <svg viewBox="0 0 64 72" role="img" aria-label={`Badge: ${name} survived`} className={className}>
      <path d="M32 2 61 18v36L32 70 3 54V18Z" fill="#0a0a20" stroke="#fcd34d" strokeWidth="3" />
      <path d="M32 9 55 21.5v29L32 63 9 50.5v-29Z" fill="none" stroke="#ff2a8a" strokeWidth="1.5" />
      <path d="m32 19 4.7 10.5 11.5 1.2-8.6 7.7 2.4 11.3L32 43.9l-10 5.8 2.4-11.3-8.6-7.7 11.5-1.2Z" fill="#fcd34d" />
    </svg>
  );
}
