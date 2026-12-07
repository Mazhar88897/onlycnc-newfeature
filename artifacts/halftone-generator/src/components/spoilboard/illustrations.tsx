import type { ReactNode } from 'react';

const MDF = '#3b3631', TRACK = '#7d8995', HOLE = '#0b0e12', T = '#00b9b3';

function Frame({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 120 90" className="h-full w-full" aria-hidden="true">{children}</svg>;
}

export function ScopeArt({ scope, kind }: { scope: 'board' | 'strip'; kind: 'holes' | 'lines' }) {
  const strips = [[6, 30], [40, 34], [78, 36]] as const;
  return (
    <Frame>
      {strips.map(([x, w], i) => <rect key={i} x={x} y={6} width={w} height={78} fill={MDF} />)}
      <rect x={36} y={6} width={4} height={78} fill={TRACK} /><rect x={74} y={6} width={4} height={78} fill={TRACK} />
      {kind === 'holes'
        ? scope === 'board'
          ? [20, 60, 100].flatMap(x => [20, 45, 70].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r={3.2} fill={x === 60 ? '#e5534b' : HOLE} stroke={T} strokeWidth={0.8} />))
          : strips.flatMap(([x, w]) => [x + w * 0.3, x + w * 0.7].flatMap(cx => [20, 45, 70].map(y => <circle key={`${cx}${y}`} cx={cx} cy={y} r={2.6} fill={HOLE} stroke={T} strokeWidth={0.8} />)))
        : scope === 'board'
          ? <g stroke={T} strokeWidth={0.7}>{[26, 54, 92].map(x => <line key={x} x1={x} y1={6} x2={x} y2={84} />)}{[32, 58].map(y => <g key={y}><line x1={6} y1={y} x2={36} y2={y} /><line x1={40} y1={y} x2={74} y2={y} /><line x1={78} y1={y} x2={114} y2={y} /></g>)}</g>
          : <g stroke={T} strokeWidth={0.7}>{strips.map(([x, w]) => <g key={x}><line x1={x + w / 2} y1={6} x2={x + w / 2} y2={84} /><line x1={x} y1={45} x2={x + w} y2={45} /></g>)}</g>}
    </Frame>
  );
}

export function DogArt({ pattern }: { pattern: 'l' | 'grid' }) {
  const pts: [number, number][] = pattern === 'l'
    ? [[16, 76], [36, 76], [56, 76], [76, 76], [96, 76], [16, 58], [16, 40], [16, 22]]
    : [24, 48, 72, 96].flatMap(x => [22, 45, 68].map(y => [x, y] as [number, number]));
  return (
    <Frame>
      <rect x={6} y={6} width={108} height={78} fill={MDF} />
      {pts.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={4.6} fill={HOLE} stroke={T} strokeWidth={0.8} />)}
      {pattern === 'l' && <g fill={T} fontSize={6} fontFamily="monospace"><path d="M6 84 l6 0 M6 84 l0 -6" stroke={T} /><text x={9} y={89} fontSize={5}>0,0</text></g>}
    </Frame>
  );
}

export function InsertArt({ recess }: { recess: boolean }) {
  return (
    <svg viewBox="0 0 120 50" className="h-14 w-full" aria-hidden="true">
      <rect x={4} y={10} width={112} height={34} fill={MDF} />
      {recess && <rect x={44} y={10} width={32} height={6} fill={HOLE} />}
      <rect x={52} y={10} width={16} height={34} fill={HOLE} />
      <rect x={54} y={16} width={12} height={28} fill="#8b929a" opacity={0.7} />
      <g stroke={T} strokeWidth={0.6} fill={T} fontSize={5.5} fontFamily="monospace">
        <line x1={52} y1={4} x2={68} y2={4} /><text x={70} y={6} stroke="none">bore</text>
        {recess && <><line x1={44} y1={48} x2={76} y2={48} /><text x={78} y={49.5} stroke="none">head recess</text></>}
      </g>
    </svg>
  );
}

export function OriginArt({ origin }: { origin: string }) {
  const x = origin.endsWith('right') ? 104 : 16, y = origin.startsWith('top') ? 14 : 76;
  return (
    <svg viewBox="0 0 120 90" className="h-20 w-auto" aria-hidden="true">
      <rect x={16} y={14} width={88} height={62} fill={MDF} />
      <circle cx={x} cy={y} r={4} fill={T} />
      <g stroke="#c4ced7" strokeWidth={0.8}><path d="M8 86 h16 M8 86 v-16" /></g>
      <text x={26} y={88} fontSize={6} fill="#c4ced7" fontFamily="monospace">+X</text>
      <text x={3} y={66} fontSize={6} fill="#c4ced7" fontFamily="monospace">+Y</text>
    </svg>
  );
}
