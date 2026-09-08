const FACETS: { d: string; opacity: number }[] = [
  { d: 'M32 5 32 33 7 21Z', opacity: 0.55 },
  { d: 'M32 5 57 21 32 33Z', opacity: 0.26 },
  { d: 'M32 33 13 45 32 59Z', opacity: 0.2 },
  { d: 'M32 33 57 21 51 45Z', opacity: 0.12 },
  { d: 'M32 33 51 45 32 59Z', opacity: 0.05 },
  { d: 'M32 33 7 21 13 45Z', opacity: 0.03 },
]

export function CrystalLogo({
  size = 34,
  className,
}: {
  size?: number
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label="شعار الكريستال"
      className={className}
    >
      {FACETS.map((f, i) => (
        <path key={i} d={f.d} fill="#ffffff" opacity={f.opacity} />
      ))}
      <path
        d="M32 5 57 21 51 45 32 59 13 45 7 21Z"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.5"
        strokeWidth="1.1"
      />
      <path
        d="M49 6l1.6 3.4L54 11l-3.4 1.6L49 16l-1.6-3.4L44 11l3.4-1.6L49 6z"
        fill="#ffffff"
        opacity="0.9"
      />
    </svg>
  )
}