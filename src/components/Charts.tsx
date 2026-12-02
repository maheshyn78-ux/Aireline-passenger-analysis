import React, { useState } from 'react';

export interface MonthlyPoint {
  month: string;
  passengers: number;
  satisfied: number;
  satisfaction_rate: number;
  avg_delay: number;
  revenue: number;
}

export function TrendComboChart({ data }: { data: MonthlyPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data.length) return null;

  const width = 680;
  const height = 250;
  const pad = { top: 24, right: 44, bottom: 34, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxPax = Math.max(...data.map((d) => d.passengers)) * 1.15;
  const barStep = plotW / data.length;
  const barW = Math.min(28, barStep * 0.54);

  const linePoints = data
    .map((d, idx) => {
      const x = pad.left + idx * barStep + barStep / 2;
      const y = pad.top + plotH - (d.satisfaction_rate / 100) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label="Monthly passenger volume and satisfaction rate"
      >
        {[0, 25, 50, 75, 100].map((pct) => {
          const y = pad.top + plotH - (pct / 100) * plotH;
          return (
            <g key={pct}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="#1E293B"
                strokeDasharray="3 3"
              />
              <text
                x={width - pad.right + 8}
                y={y + 4}
                fill="#64748B"
                fontSize="10"
                className="font-mono-tabular"
              >
                {pct}%
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const x = pad.left + idx * barStep + (barStep - barW) / 2;
          const barH = (d.passengers / maxPax) * plotH;
          const y = pad.top + plotH - barH;
          const isHovered = hoverIdx === idx;
          return (
            <g
              key={d.month}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={pad.left + idx * barStep}
                y={pad.top}
                width={barStep}
                height={plotH}
                fill="transparent"
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={3}
                fill={isHovered ? '#0EA5E9' : '#1E3A5F'}
              />
              <text
                x={pad.left + idx * barStep + barStep / 2}
                y={height - 10}
                textAnchor="middle"
                fill={isHovered ? '#F8FAFC' : '#64748B'}
                fontSize="10"
                className="font-mono-tabular"
              >
                {d.month.slice(2)}
              </text>
            </g>
          );
        })}

        <polyline
          fill="none"
          stroke="#38BDF8"
          strokeWidth="2.2"
          strokeLinejoin="round"
          points={linePoints}
        />

        {data.map((d, idx) => {
          const cx = pad.left + idx * barStep + barStep / 2;
          const cy = pad.top + plotH - (d.satisfaction_rate / 100) * plotH;
          const isHovered = hoverIdx === idx;
          return (
            <circle
              key={`pt-${d.month}`}
              cx={cx}
              cy={cy}
              r={isHovered ? 5 : 3.2}
              fill={isHovered ? '#F8FAFC' : '#38BDF8'}
              stroke="#0F172A"
              strokeWidth="1.5"
              pointerEvents="none"
            />
          );
        })}

        <text
          x={pad.left - 8}
          y={pad.top + 4}
          textAnchor="end"
          fill="#64748B"
          fontSize="10"
          className="font-mono-tabular"
        >
          {Math.round(maxPax).toLocaleString()}
        </text>
        <text
          x={pad.left - 8}
          y={pad.top + plotH + 4}
          textAnchor="end"
          fill="#64748B"
          fontSize="10"
          className="font-mono-tabular"
        >
          0
        </text>
      </svg>

      {hovered && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
          <span className="font-medium text-slate-100 font-mono-tabular">{hovered.month}</span>
          <div className="flex items-center gap-4 font-mono-tabular">
            <span>Passengers: {hovered.passengers.toLocaleString()}</span>
            <span className="text-sky-400">Satisfied: {hovered.satisfaction_rate}%</span>
            <span>Avg delay: {hovered.avg_delay}m</span>
          </div>
        </div>
      )}
    </div>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  count?: number;
  maxValue?: number;
  tone?: 'sky' | 'emerald' | 'amber' | 'rose';
}

export function HorizontalBarList({
  items,
  unit = '%',
  maxScale = 100,
}: {
  items: BarDatum[];
  unit?: string;
  maxScale?: number;
}) {
  const toneColor = (val: number, explicit?: BarDatum['tone']) => {
    if (explicit === 'sky') return 'bg-sky-500';
    if (explicit === 'emerald') return 'bg-emerald-500';
    if (explicit === 'amber') return 'bg-amber-500';
    if (explicit === 'rose') return 'bg-rose-500';
    if (unit === '%') {
      if (val >= 70) return 'bg-emerald-500';
      if (val >= 45) return 'bg-sky-500';
      return 'bg-rose-500';
    }
    return 'bg-sky-500';
  };

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(0, Math.min(100, (item.value / maxScale) * 100));
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="text-slate-200 font-medium truncate">{item.label}</span>
              <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                {item.count !== undefined && (
                  <span className="text-slate-500">{item.count.toLocaleString()} pax</span>
                )}
                <span className="text-slate-100 font-medium w-14 text-right">
                  {item.value}
                  {unit}
                </span>
              </div>
            </div>
            <div className="h-2 w-full bg-slate-800/90 rounded-sm overflow-hidden">
              <div
                className={`h-full rounded-sm transition-all duration-200 ${toneColor(
                  item.value,
                  item.tone
                )}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface RatingGapDatum {
  dimension: string;
  satisfied: number;
  dissatisfied: number;
  gap: number;
}

export function ServiceRatingsGapChart({ data }: { data: RatingGapDatum[] }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs text-slate-400 pb-1 border-b border-slate-800">
        <span>Service Dimension (1–5 scale)</span>
        <div className="flex items-center gap-4">
          <span className="text-emerald-400">Satisfied</span>
          <span className="text-rose-400">Dissatisfied</span>
          <span className="w-12 text-right">Gap</span>
        </div>
      </div>
      {data.map((row) => (
        <div key={row.dimension} className="grid grid-cols-12 items-center gap-3 py-1 text-xs">
          <span className="col-span-4 text-slate-200 truncate">{row.dimension}</span>
          <div className="col-span-6 space-y-1">
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-sm"
                  style={{ width: `${(row.satisfied / 5) * 100}%` }}
                />
              </div>
              <span className="w-8 text-right font-mono-tabular text-emerald-400">
                {row.satisfied.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-rose-500 rounded-sm"
                  style={{ width: `${(row.dissatisfied / 5) * 100}%` }}
                />
              </div>
              <span className="w-8 text-right font-mono-tabular text-rose-400">
                {row.dissatisfied.toFixed(2)}
              </span>
            </div>
          </div>
          <span className="col-span-2 text-right font-mono-tabular text-slate-300">
            +{row.gap.toFixed(2)}
          </span>
        </div>
      ))}
    </div>
  );
}
