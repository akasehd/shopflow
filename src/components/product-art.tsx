/**
 * Generated product artwork: a calm, consistent tile per product derived from
 * its hue and category, so the demo store needs no image files. Swap this for
 * real photography with next/image in a production catalog.
 */
const SHAPES: Record<string, (c: string) => React.ReactNode> = {
  Desk: (c) => <><rect x="60" y="150" width="280" height="18" rx="4" fill={c} /><rect x="90" y="168" width="14" height="80" fill={c} opacity=".7" /><rect x="296" y="168" width="14" height="80" fill={c} opacity=".7" /><rect x="140" y="92" width="120" height="58" rx="6" fill={c} opacity=".45" /></>,
  Lighting: (c) => <><circle cx="200" cy="120" r="60" fill={c} opacity=".25" /><path d="M150 200 L200 90 L250 200 Z" fill={c} opacity=".8" /><rect x="192" y="200" width="16" height="50" fill={c} /><rect x="150" y="250" width="100" height="10" rx="5" fill={c} /></>,
  Paper: (c) => <><rect x="120" y="70" width="150" height="200" rx="8" fill={c} opacity=".35" transform="rotate(-6 195 170)" /><rect x="135" y="70" width="150" height="200" rx="8" fill={c} opacity=".85" /><path d="M160 120h100M160 150h100M160 180h70" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".7" /></>,
  Kitchen: (c) => <><rect x="135" y="100" width="120" height="140" rx="18" fill={c} opacity=".85" /><path d="M255 135 h20 a28 28 0 0 1 0 56 h-20" fill="none" stroke={c} strokeWidth="16" opacity=".85" /><path d="M170 80 q10 -20 0 -40 M200 80 q10 -20 0 -40" stroke={c} strokeWidth="6" fill="none" strokeLinecap="round" opacity=".4" /></>,
  Comfort: (c) => <><ellipse cx="200" cy="190" rx="130" ry="55" fill={c} opacity=".3" /><rect x="90" y="120" width="220" height="90" rx="45" fill={c} opacity=".85" /><path d="M130 165 h140" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".5" /></>,
};

export function ProductArt({ hue, category, name, className }: { hue: number; category: string; name: string; className?: string }) {
  const main = `hsl(${hue} 42% 46%)`;
  const bg = `hsl(${hue} 38% 92%)`;
  const shape = SHAPES[category] ?? SHAPES.Desk;
  return (
    <svg viewBox="0 0 400 320" className={className} role="img" aria-label={name} preserveAspectRatio="xMidYMid slice">
      <rect width="400" height="320" fill={bg} />
      <circle cx="340" cy="40" r="90" fill={main} opacity=".07" />
      {shape(main)}
    </svg>
  );
}
