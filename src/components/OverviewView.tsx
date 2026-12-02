import React from 'react';
import type { SummaryKPIs } from '../types/analytics';
import {
  HorizontalBarList,
  ServiceRatingsGapChart,
  TrendComboChart,
  type MonthlyPoint,
  type RatingGapDatum,
} from './Charts';

export interface BreakdownItem {
  label: string;
  passengers: number;
  satisfied: number;
  satisfaction_rate: number;
  avg_fare?: number;
  avg_rating?: number;
}

export interface BreakdownsPayload {
  by_class: BreakdownItem[];
  by_channel: BreakdownItem[];
  by_purpose: BreakdownItem[];
  by_loyalty: BreakdownItem[];
  by_age: BreakdownItem[];
  by_delay: BreakdownItem[];
  service_ratings: RatingGapDatum[];
}

function formatINR(amount: number): string {
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)} Cr`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function OverviewView({
  summary,
  trend,
  breakdowns,
}: {
  summary: SummaryKPIs;
  trend: MonthlyPoint[];
  breakdowns: BreakdownsPayload;
}) {
  const kpis = [
    {
      label: 'Passenger Journeys',
      value: summary.total_passengers.toLocaleString(),
      sub: `${summary.routes_count} routes · ${summary.months_count} months`,
      tone: 'text-slate-100',
    },
    {
      label: 'Satisfied Passengers',
      value: summary.satisfied_count.toLocaleString(),
      sub: `${summary.dissatisfied_count.toLocaleString()} dissatisfied`,
      tone: 'text-emerald-400',
    },
    {
      label: 'Satisfaction Rate',
      value: `${summary.satisfaction_rate}%`,
      sub: 'MongoDB $group aggregate',
      tone: 'text-sky-400',
    },
    {
      label: 'Avg Departure Delay',
      value: `${summary.avg_departure_delay} min`,
      sub: `Mean distance ${summary.avg_distance_km.toLocaleString()} km`,
      tone: 'text-amber-400',
    },
    {
      label: 'Total Fare Revenue',
      value: formatINR(summary.total_revenue_inr),
      sub: `Avg passenger age ${summary.avg_age} yrs`,
      tone: 'text-slate-100',
    },
    {
      label: 'Avg Service Rating',
      value: `${summary.avg_service_rating} / 5`,
      sub: '10 SERVQUAL dimensions',
      tone: 'text-slate-100',
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-medium text-slate-400">{k.label}</span>
            <span className={`text-2xl font-semibold tracking-tight font-mono-tabular ${k.tone}`}>
              {k.value}
            </span>
            <span className="text-xs text-slate-500 truncate">{k.sub}</span>
          </div>
        ))}
      </section>

      {/* Primary Row: Monthly Trend & Class Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-lg p-5">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Monthly Volume & Satisfaction Trend
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Bars show passenger count · Line tracks satisfaction rate across 12 months
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono-tabular shrink-0">
              $group: travel_month
            </span>
          </div>
          <TrendComboChart data={trend} />
        </div>

        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-slate-100">
                Satisfaction by Travel Class
              </h2>
              <span className="text-xs text-slate-500 font-mono-tabular">$group: travel_class</span>
            </div>
            <HorizontalBarList
              items={breakdowns.by_class.map((c) => ({
                label: c.label,
                value: c.satisfaction_rate,
                count: c.passengers,
              }))}
            />
          </div>

          <div className="border-t border-slate-800 pt-4">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Travel Purpose & Loyalty Split
              </h3>
            </div>
            <HorizontalBarList
              items={[
                ...breakdowns.by_purpose.map((p) => ({
                  label: p.label,
                  value: p.satisfaction_rate,
                  count: p.passengers,
                })),
                ...breakdowns.by_loyalty.map((l) => ({
                  label: l.label === 'disloyal Customer' ? 'Disloyal Customer' : l.label,
                  value: l.satisfaction_rate,
                  count: l.passengers,
                })),
              ]}
            />
          </div>
        </div>
      </div>

      {/* Secondary Row: SERVQUAL Gaps, Delay Bands, Age & Channel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-lg p-5">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                SERVQUAL Dimension Rating Gaps
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Mean 1–5 rating comparison between satisfied and dissatisfied passengers
              </p>
            </div>
          </div>
          <ServiceRatingsGapChart data={breakdowns.service_ratings} />
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 gap-6">
          <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
            <div className="flex items-baseline justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-slate-100">
                Satisfaction by Departure Delay Band
              </h2>
              <span className="text-xs text-slate-500 font-mono-tabular">$bucket: departure_delay</span>
            </div>
            <HorizontalBarList
              items={breakdowns.by_delay.map((d) => ({
                label: d.label,
                value: d.satisfaction_rate,
                count: d.passengers,
              }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-100 mb-3">
                By Age Cohort
              </h2>
              <HorizontalBarList
                items={breakdowns.by_age.map((a) => ({
                  label: `${a.label} yrs`,
                  value: a.satisfaction_rate,
                  count: a.passengers,
                  tone: 'sky',
                }))}
              />
            </div>

            <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-100 mb-3">
                By Booking Channel
              </h2>
              <HorizontalBarList
                items={breakdowns.by_channel.map((ch) => ({
                  label: ch.label,
                  value: ch.satisfaction_rate,
                  count: ch.passengers,
                }))}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
