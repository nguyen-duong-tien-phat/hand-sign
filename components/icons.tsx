export function Svg({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="flex-none">
      {children}
    </svg>
  );
}

export function HandGhost({ size, opacity }: { size: number; opacity: number }) {
  return (
    <svg viewBox="-3 1 114 114" width={size} height={size} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ opacity }}>
      <path stroke="#fff" strokeWidth="1.6" d="M60 106 44 90 30 78 18 66 8 52M60 106 42 66 40 44 39 28 38 12M58 60 60 46 54 52 52 62M74 64 76 50 70 56 68 66M60 106 88 74 94 58 98 44 101 31M42 66 58 60 74 64 88 74" />
    </svg>
  );
}
