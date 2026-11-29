import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SubjectSummary, TermPoint } from '../lib/analytics';
import type { AcademicRecord } from '../types/prowessify';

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
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[300px] h-auto"
        role="img"
        aria-label="Holistic potential radar chart"
      >
        {levels.map((lvl) => {
          const pts = axes.map((_, i) => pointFor(i, lvl)).join(' ');
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke="rgba(55, 0, 60, 0.1)"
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
              stroke="rgba(55, 0, 60, 0.1)"
              strokeWidth="1"
            />
          );
        })}

        {comparePoints && (
          <polygon
            points={comparePoints}
            fill="rgba(4, 120, 87, 0.14)"
            stroke="#047857"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
        )}

        <polygon
          points={primaryPoints}
          fill="rgba(55, 0, 60, 0.16)"
          stroke="#37003C"
          strokeWidth="2.5"
        />

        {axes.map((a, i) => {
          const [px, py] = pointFor(i, a.value).split(',').map(Number);
          return <circle key={a.label} cx={px} cy={py} r="4" fill="#37003C" />;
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
              className="fill-[#6E6E73] text-[10px] font-medium"
            >
              {a.label}
            </text>
          );
        })}
      </svg>

      <div className="flex items-center gap-6 text-xs text-[#6E6E73] mt-1">
        <span className="flex items-center gap-2 font-medium text-[#1D1D1F]">
          <span className="w-3 h-0.5 bg-[#37003C] inline-block" />
          {primaryLabel}
        </span>
        {compareLabel && (
          <span className="flex items-center gap-2 font-medium text-[#047857]">
            <span className="w-3 h-0.5 bg-[#047857] inline-block" />
            {compareLabel}
          </span>
        )}
      </div>
    </div>
  );
};

interface TrendDataPoint {
  label: string;
  percentage: number;
  title: string;
  subject: string;
  term: string;
  dateLabel: string;
  scoreDetail?: string;
  verified?: boolean;
  isAnomalyDrop?: boolean;
  assessmentCount?: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: TrendDataPoint }>;
}

const AcademicTrendsTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-white border border-black/[0.1] rounded-xl px-3.5 py-2.5 shadow-lg max-w-[240px]">
      <p className="text-xs font-bold text-[#1D1D1F] leading-snug">{pt.title}</p>
      <p className="text-[11px] text-[#6E6E73] mt-0.5">
        {pt.subject} · {pt.term}
      </p>
      <div className="flex items-baseline justify-between gap-4 mt-2 pt-2 border-t border-black/[0.06]">
        <span className="text-base font-bold font-mono tabular-nums text-[#37003C]">
          {pt.percentage}%
        </span>
        <span className="text-[11px] font-mono tabular-nums text-[#6E6E73]">
          {pt.scoreDetail || `${pt.assessmentCount ?? 1} records`}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 mt-1 text-[10px]">
        <span className="text-[#6E6E73] font-mono">{pt.dateLabel}</span>
        {pt.verified !== undefined && (
          <span className={pt.verified ? 'text-[#047857] font-semibold' : 'text-[#6E6E73]'}>
            {pt.verified ? 'Teacher Verified' : 'Self-Logged'}
          </span>
        )}
        {pt.isAnomalyDrop && (
          <span className="text-[#E90052] font-semibold">Term Drop Alert</span>
        )}
      </div>
    </div>
  );
};

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const AcademicTrendsChart: React.FC<{
  academics: AcademicRecord[];
  termSeries: TermPoint[];
}> = ({ academics, termSeries }) => {
  const [viewMode, setViewMode] = useState<'timeline' | 'terms'>('timeline');
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');

  const subjects = useMemo(() => {
    const unique = Array.from(new Set(academics.map((a) => a.subject).filter(Boolean)));
    return unique.sort((a, b) => a.localeCompare(b));
  }, [academics]);

  const effectiveSubject =
    selectedSubject === 'ALL' || subjects.includes(selectedSubject) ? selectedSubject : 'ALL';

  const timelineData: TrendDataPoint[] = useMemo(() => {
    const filtered =
      effectiveSubject === 'ALL'
        ? academics
        : academics.filter((a) => a.subject === effectiveSubject);

    return [...filtered]
      .sort((a, b) => {
        const cmp = a.recordedAt.localeCompare(b.recordedAt);
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title);
      })
      .map((rec, idx) => ({
        label: rec.recordedAt ? formatShortDate(rec.recordedAt) : `#${idx + 1}`,
        percentage: rec.percentage,
        title: rec.title,
        subject: rec.subject,
        term: rec.term,
        dateLabel: rec.recordedAt || rec.term,
        scoreDetail: `${rec.score}/${rec.maxScore}`,
        verified: rec.verifiedByTeacher,
      }));
  }, [academics, effectiveSubject]);

  const termData: TrendDataPoint[] = useMemo(
    () =>
      termSeries.map((pt) => ({
        label: pt.term,
        percentage: pt.average,
        title: `${pt.term} Average`,
        subject: 'All Subjects',
        term: pt.term,
        dateLabel: `${pt.count} ${pt.count === 1 ? 'assessment' : 'assessments'}`,
        assessmentCount: pt.count,
        isAnomalyDrop: pt.isAnomalyDrop,
      })),
    [termSeries]
  );

  const chartData = viewMode === 'timeline' ? timelineData : termData;

  const stats = useMemo(() => {
    if (chartData.length === 0) return null;
    const first = chartData[0].percentage;
    const latest = chartData[chartData.length - 1].percentage;
    const peak = Math.max(...chartData.map((d) => d.percentage));
    const delta = Math.round((latest - first) * 10) / 10;
    return { latest, peak, delta };
  }, [chartData]);

  if (academics.length === 0 && termSeries.length === 0) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center text-center px-6 border border-dashed border-black/[0.12] rounded-2xl bg-[#F5F5F7]/50">
        <p className="text-sm font-semibold text-[#1D1D1F]">No grade trajectory logged yet</p>
        <p className="text-xs text-[#6E6E73] mt-1 max-w-sm">
          Add two or more academic assessments across dates or terms to visualize progression trends
          and benchmark growth.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl bg-[#F5F5F7] p-1 border border-black/[0.06]"
            role="tablist"
            aria-label="Academic trends view mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'timeline'}
              onClick={() => setViewMode('timeline')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'timeline'
                  ? 'bg-white text-[#37003C] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Assessment Timeline
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'terms'}
              onClick={() => setViewMode('terms')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'terms'
                  ? 'bg-white text-[#37003C] shadow-xs'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Term Averages
            </button>
          </div>

          {viewMode === 'timeline' && subjects.length > 1 && (
            <select
              aria-label="Filter academic trends by subject"
              value={effectiveSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium text-[#1D1D1F] bg-[#F5F5F7] border border-black/[0.08] rounded-xl cursor-pointer"
            >
              <option value="ALL">All Subjects ({academics.length})</option>
              {subjects.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          )}
        </div>

        {stats && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <div>
              <span className="text-[#6E6E73] font-sans mr-1.5">Latest</span>
              <span className="font-bold text-[#1D1D1F]">{stats.latest}%</span>
            </div>
            <div>
              <span className="text-[#6E6E73] font-sans mr-1.5">Peak</span>
              <span className="font-bold text-[#1D1D1F]">{stats.peak}%</span>
            </div>
            {chartData.length > 1 && (
              <div>
                <span className="text-[#6E6E73] font-sans mr-1.5">Net Change</span>
                <span
                  className={`font-bold ${
                    stats.delta > 0
                      ? 'text-[#047857]'
                      : stats.delta < 0
                        ? 'text-[#E90052]'
                        : 'text-[#6E6E73]'
                  }`}
                >
                  {stats.delta > 0 ? `+${stats.delta}%` : `${stats.delta}%`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="w-full h-[270px] min-w-0" role="img" aria-label="Academic Trends grade progression chart">
        <ResponsiveContainer width="100%" height={270}>
          <AreaChart data={chartData} margin={{ top: 14, right: 16, left: -14, bottom: 4 }}>
            <defs>
              <linearGradient id="academicTrendsGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#37003C" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#37003C" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0, 0, 0, 0.06)" />
            <XAxis
              dataKey="label"
              tick={{ fill: '#6E6E73', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(0, 0, 0, 0.08)' }}
              minTickGap={16}
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tickFormatter={(val) => `${val}%`}
              tick={{ fill: '#6E6E73', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <ReferenceLine
              y={75}
              stroke="#047857"
              strokeDasharray="4 4"
              strokeOpacity={0.55}
              label={{
                value: '75% Mastery',
                position: 'insideTopRight',
                fill: '#047857',
                fontSize: 10,
                fontWeight: 600,
              }}
            />
            <Tooltip content={<AcademicTrendsTooltip />} />
            <Area
              type="monotone"
              dataKey="percentage"
              stroke="#37003C"
              strokeWidth={2.5}
              fill="url(#academicTrendsGradient)"
              dot={{ r: 3.5, fill: '#37003C', stroke: '#FFFFFF', strokeWidth: 1.5 }}
              activeDot={{ r: 5.5, fill: '#37003C', stroke: '#FFFFFF', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export const AcademicTrendChart: React.FC<{ series: TermPoint[] }> = ({ series }) => {
  if (series.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-[#6E6E73] border border-dashed border-black/[0.1] rounded-2xl">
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
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-auto"
      role="img"
      aria-label="Academic term progression chart"
    >
      {[0, 25, 50, 75, 100].map((tick) => {
        const y = padY + ((100 - tick) / 100) * innerH;
        return (
          <g key={tick}>
            <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="rgba(0,0,0,0.05)" strokeWidth="1" />
            <text
              x={padX - 8}
              y={y}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-[#6E6E73] text-[10px] font-mono tabular-nums"
            >
              {tick}%
            </text>
          </g>
        );
      })}

      {coords.length > 1 && (
        <polyline fill="none" stroke="#37003C" strokeWidth="2.5" points={polyline} />
      )}

      {coords.map((c) => (
        <g key={c.term}>
          <circle
            cx={c.x}
            cy={c.y}
            r="5"
            fill={c.isAnomalyDrop ? '#E90052' : '#37003C'}
            stroke="#ffffff"
            strokeWidth="2"
          />
          <text
            x={c.x}
            y={c.y - 11}
            textAnchor="middle"
            className={`text-[10px] font-mono font-semibold tabular-nums ${
              c.isAnomalyDrop ? 'fill-[#E90052]' : 'fill-[#1D1D1F]'
            }`}
          >
            {c.average}%{c.isAnomalyDrop ? ' ▼' : ''}
          </text>
          <text x={c.x} y={h - 6} textAnchor="middle" className="fill-[#6E6E73] text-[10px]">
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
      <p className="text-sm text-[#6E6E73] py-6 text-center">No subject scores recorded yet.</p>
    );
  }

  return (
    <div className="space-y-3.5">
      {subjects.map((subj) => {
        const barColor =
          subj.status === 'Strong'
            ? 'bg-[#047857]'
            : subj.status === 'Steady'
              ? 'bg-[#37003C]'
              : 'bg-[#E90052]';
        const statusColor =
          subj.status === 'Strong'
            ? 'text-[#047857]'
            : subj.status === 'Steady'
              ? 'text-[#6E6E73]'
              : 'text-[#E90052]';

        return (
          <div key={subj.subject} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-[#1D1D1F] truncate">{subj.subject}</span>
                <span aria-hidden="true" className="text-black/20">
                  ·
                </span>
                <span className={`font-medium ${statusColor}`}>{subj.status}</span>
              </div>
              <div className="font-mono tabular-nums text-[#1D1D1F] shrink-0">
                {subj.average}%
                {subj.trendDelta !== 0 && (
                  <span
                    className={
                      subj.trendDelta > 0 ? 'text-[#047857] ml-2' : 'text-[#E90052] ml-2'
                    }
                  >
                    {subj.trendDelta > 0 ? `+${subj.trendDelta}%` : `${subj.trendDelta}%`}
                  </span>
                )}
              </div>
            </div>
            <div className="h-2 bg-black/[0.06] rounded-full overflow-hidden">
              <div
                className={`h-full ${barColor} rounded-full transition-all duration-300 ease-apple`}
                style={{ width: `${Math.min(100, Math.max(4, subj.average))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
