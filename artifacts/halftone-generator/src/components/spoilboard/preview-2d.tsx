import type { Geometry } from '@/lib/spoilboard/geometry';

/** Flat SVG fallback: physical +Y up via a flipped group. */
export function Preview2D({ g, conflicts, machined }: { g: Geometry; conflicts: Set<string>; machined: boolean }) {
  const e = g.surfacing ?? g.board;
  const pad = Math.max(e.width, e.height) * 0.1;
  const sw = Math.max(e.width, e.height) / 500;
  return (
    <svg data-testid="preview-2d" role="img" aria-label="Top-down spoilboard preview" className="h-full w-full"
      viewBox={`${e.x - pad} ${-(e.y + e.height) - pad} ${e.width + 2 * pad} ${e.height + 2 * pad}`}>
      <g transform="scale(1,-1)">
        {g.surfacing && <rect x={g.surfacing.x} y={g.surfacing.y} width={g.surfacing.width} height={g.surfacing.height} fill="none" stroke="#00b9b3" strokeWidth={sw} strokeDasharray={`${sw * 6} ${sw * 4}`} />}
        {machined && <rect x={0} y={0} width={g.board.width} height={g.board.height} fill="#5d5248" />}
        {g.strips.map((s, i) => <rect key={i} x={s.x} y={s.y} width={s.width} height={s.height} fill="#8a7d6f" stroke="#5d5248" strokeWidth={sw} />)}
        {g.tracks.map((t, i) => <rect key={i} x={t.x} y={t.y} width={t.width} height={t.height} fill="#9aa4ae" stroke="#4d5661" strokeWidth={sw} />)}
        {g.lines.map((l, i) => <line key={i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#3f3730" strokeWidth={sw * 0.8} />)}
        {g.borders.map((points, i) => <polyline key={`border-${i}`} points={points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#d1a56b" strokeWidth={sw * 1.2} />)}
        {g.holes.map(h => {
          const bad = conflicts.has(h.id);
          return (
            <g key={h.id}>
              {h.headRadius > 0 && <circle cx={h.x} cy={h.y} r={h.headRadius} fill={h.excluded ? 'none' : '#3a332c'} stroke={bad ? '#e5534b' : '#2a241f'} strokeWidth={sw} strokeDasharray={h.excluded ? `${sw * 3} ${sw * 2}` : undefined} />}
              <circle cx={h.x} cy={h.y} r={h.radius} fill={h.excluded ? 'none' : bad ? '#5a1f1c' : '#16130f'} stroke={bad ? '#e5534b' : h.excluded ? '#8a96a3' : '#2a241f'} strokeWidth={bad ? sw * 2 : sw} strokeDasharray={h.excluded ? `${sw * 3} ${sw * 2}` : undefined} />
            </g>
          );
        })}
        <g stroke="#e8eef3" strokeWidth={sw * 1.5}>
          <line x1={g.origin.x} y1={g.origin.y} x2={g.origin.x + pad * 0.65} y2={g.origin.y} stroke="#e5534b" />
          <line x1={g.origin.x} y1={g.origin.y} x2={g.origin.x} y2={g.origin.y + pad * 0.65} stroke="#4cc38a" />
        </g>
        <circle cx={g.origin.x} cy={g.origin.y} r={sw * 5} fill="#00b9b3" />
      </g>
      <g fontSize={sw * 7} fontFamily="monospace">
        <text x={g.origin.x + pad * 0.7} y={-g.origin.y} fill="#ff8a80">+X</text>
        <text x={g.origin.x} y={-g.origin.y - pad * 0.72} fill="#7fdcae">+Y</text>
        <text x={g.origin.x + sw * 6} y={-g.origin.y + sw * 10} fill="#00e0d8">0,0</text>
      </g>
    </svg>
  );
}
