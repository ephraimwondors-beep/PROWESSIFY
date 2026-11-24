import React from 'react';
import type { SubjectSummary, TermPoint } from '../lib/analytics';

interface RadarAxis {
  label: string;
  value: number;
  compareValue?: number;
}

export const HolisticRadarChart: React.FC<{
  axes: RadarAxis[];
  primaryLabel?: string;
  compareLabel?: string;
}> = ({ axes, primaryLabel = 'Learner', compareLabel }) => {
  const size = 300;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 98;
  const levels = [25, 50, 75, 100];

  const angleFor = (idx: number) => (Math.PI * 2 * idx) / axes.length - Math.PI / 2;

  const pointFor = (idx: number, val: number) => {
    const r = (Math.max(0, Math.min(100, val)) / 100) * radius;
    const angle = angleFor(idx);
    return `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`;
  };

  const primaryPoints = axes.map((a, i) => pointFor(i, a.value)).join(' ');
  const comparePoints =
    compareLabel && axes.every((a) => a.compareValue !== undefined)
      ? axes.map((a, i) => pointFor(i, a.compareValue ?? 0)).join(' ')
      : null;

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[300px] h-auto" role="img" aria-label="Holistic potential radar chart">
        {levels.map((lvl) => {
          const pts = axes.map((_, i) => pointFor(i, lvl)).join(' ');
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="1"
            />
          );
        })}

        {axes.map((_, i) => {
          const end = pointFor(i, 100);
          const [x2, y2] = end.split(',');
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={x2}
              y2={y2}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
          );
        })}

        {comparePoints && (
          <polygon
            points={comparePoints}
            fill="rgba(217, 119, 6, 0.14)"
            stroke="#d97706"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
        )}

        <polygon
          points={primaryPoints}
          fill="rgba(29, 78, 216, 0.16)"
          stroke="#1d4ed8"
          strokeWidth="2.5"
        />

        {axes.map((a, i) => {
          const [px, py] = pointFor(i, a.value).split(',').map(Number);
          return <circle key={a.label} cx={px} cy={py} r="4" fill="#1d4ed8" />;
        })}

        {axes.map((a, i) => {
          const angle = angleFor(i);
          const labelR = radius + 28;
          const lx = cx + labelR * Math.cos(angle);
          const ly = cy + labelR * Math.sin(angle);
          const anchor =
            Math.abs(Math.cos(angle)) < 0.2 ? 'middle' : Math.cos(angle) > 0 ? 'start' : 'end';
          return (
            <text
              key={a.label}
              x={lx}
              y={ly}
              textAnchor={anchor}
              dominantBaseline="middle"
              className="fill-slate-600 text-[10px] font-medium"
            >
              {a.label}
            </text>
          );
        })}
      </svg>

      <div className="flex items-center gap-6 text-xs text-slate-600 mt-1">
        <span className="flex items-center gap-2">
          <span className="w-3 h-0.5 bg-blue-700 inline-block" />
          {primaryLabel}
        </span>
        {compareLabel && (
          <span className="flex items-center gap-2">
            <span className="w-3 h-0.5 bg-amber-600 inline-block" />
            {compareLabel}
          </span>
        )}
      </div>
    </div>
  );
};

export const AcademicTrendChart: React.FC<{ series: TermPoint[] }> = ({ series }) => {
  if (series.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
        Log academic records across terms to plot progression and anomaly shifts.
      </div>
    );
  }

  const w = 480;
  const h = 180;
  const padX = 44;
  const padY = 24;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  const coords = series.map((pt, idx) => {
    const x = series.length === 1 ? padX + innerW / 2 : padX + (idx / (series.length - 1)) * innerW;
    const y = padY + ((100 - pt.average) / 100) * innerH;
    return { ...pt, x, y };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" role="img" aria-label="Academic term progression chart">
      {[0, 25, 50, 75, 100].map((tick) => {
        const y = padY + ((100 - tick) / 100) * innerH;
        return (
          <g key={tick}>
            <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#f1f5f9" strokeWidth="1" />
            <text
              x={padX - 8}
              y={y}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-slate-400 text-[10px] font-mono tabular-nums"
            >
              {tick}%
            </text>
          </g>
        );
      })}

      {coords.length > 1 && (
        <polyline
          fill="none"
          stroke="#1d4ed8"
          strokeWidth="2.5"
          points={polyline}
        />
      )}

      {coords.map((c) => (
        <g key={c.term}>
          <circle
            cx={c.x}
            cy={c.y}
            r="5"
            fill={c.isAnomalyDrop ? '#dc2626' : '#1d4ed8'}
            stroke="#ffffff"
            strokeWidth="2"
          />
          <text
            x={c.x}
            y={c.y - 11}
            textAnchor="middle"
            className={`text-[10px] font-mono font-semibold tabular-nums ${
              c.isAnomalyDrop ? 'fill-red-600' : 'fill-slate-800'
            }`}
          >
            {c.average}%{c.isAnomalyDrop ? ' ▼' : ''}
          </text>
          <text
            x={c.x}
            y={h - 6}
            textAnchor="middle"
            className="fill-slate-500 text-[10px]"
          >
            {c.term}
          </text>
        </g>
      ))}
    </svg>
  );
};

export const SubjectBreakdownBars: React.FC<{ subjects: SubjectSummary[] }> = ({ subjects }) => {
  if (subjects.length === 0) {
    return (
      <p className="text-sm text-slate-500 py-6 text-center">
        No subject scores recorded yet.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {subjects.map((subj) => {
        const barColor =
          subj.status === 'Strong'
            ? 'bg-emerald-600'
            : subj.status === 'Steady'
              ? 'bg-blue-700'
              : 'bg-amber-600';
        const statusColor =
          subj.status === 'Strong'
            ? 'text-emerald-700'
            : subj.status === 'Steady'
              ? 'text-slate-600'
              : 'text-amber-700';

        return (
          <div key={subj.subject} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-slate-900 truncate">{subj.subject}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={statusColor}>{subj.status}</span>
              </div>
              <div className="font-mono tabular-nums text-slate-700 shrink-0">
                {subj.average}%
                {subj.trendDelta !== 0 && (
                  <span className={subj.trendDelta > 0 ? 'text-emerald-700 ml-2' : 'text-red-600 ml-2'}>
                    {subj.trendDelta > 0 ? `+${subj.trendDelta}%` : `${subj.trendDelta}%`}
                  </span>
                )}
              </div>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full ${barColor} rounded-full transition-all duration-300`}
                style={{ width: `${Math.min(100, Math.max(4, subj.average))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
