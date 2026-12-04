// Draws a unit's floor plan to scale (10x30 is the largest), with a roll-up door.
export default function UnitFootprint({ size }) {
  const match = /^(\d+)x(\d+)$/.exec(size || "");
  const [w, d] = match ? [Number(match[1]), Number(match[2])] : [10, 10];
  const scale = 5.2;
  const width = d * scale + 8; // depth runs left-to-right so long units fit the card
  const height = w * scale + 8;
  return (
    <svg width={Math.max(width, 40)} height={Math.max(height, 30)} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <rect x="4" y="4" width={d * scale} height={w * scale} rx="3" fill="#fff" stroke="#142c54" strokeWidth="1.6" />
      {Array.from({ length: Math.floor((w * scale) / 6) }, (_, i) => (
        <line key={i} x1="8" x2="14" y1={9 + i * 6} y2={9 + i * 6} stroke="#cdd6e4" strokeWidth="1" />
      ))}
      <rect x={d * scale - 1} y={4 + (w * scale) * 0.15} width="5" height={w * scale * 0.7} rx="1.5" fill="#f07c1b" />
    </svg>
  );
}
