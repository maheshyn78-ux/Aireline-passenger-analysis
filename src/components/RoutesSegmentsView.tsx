import React from 'react';
import type { SegmentProfile, SilhouettePoint } from '../types/analytics';

export interface RouteMetric {
  route: string;
  passengers: number;
  satisfied: number;
  satisfaction_rate: number;
  avg_delay: number;
  avg_fare: number;
  avg_rating: number;
  revenue: number;
}

export function RoutesSegmentsView({
  routes,
  segments,
  silhouette,
}: {
  routes: RouteMetric[];
  segments: SegmentProfile[];
  silhouette: SilhouettePoint[];
}) {
  return (
    <div className="space-y-6">
      {/* K-Means Segments + Silhouette Validation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#111827] border border-slate-800 rounded-lg p-5">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                K-Means Passenger Segments (k = 4)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Clustered on 7 behavioural features and persisted to MongoDB segment_profiles & Hive mart
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono-tabular">25,000 journeys</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Segment Profile</th>
                  <th className="py-2.5 px-3 font-medium text-right">Size</th>
                  <th className="py-2.5 px-3 font-medium text-right">Share</th>
                  <th className="py-2.5 px-3 font-medium text-right">Avg Age</th>
                  <th className="py-2.5 px-3 font-medium text-right">Avg Fare</th>
                  <th className="py-2.5 px-3 font-medium text-right">Avg Rating</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Satisfied</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {segments.map((seg) => {
                  const satTone =
                    seg.satisfaction_rate >= 70
                      ? 'text-emerald-400'
                      : seg.satisfaction_rate >= 45
                      ? 'text-amber-400'
                      : 'text-rose-400';
                  return (
                    <tr key={seg.segment} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-100">{seg.segment}</div>
                        <div className="text-slate-500 font-mono-tabular mt-0.5">
                          {seg.avg_distance.toLocaleString()} km avg · {seg.business_travel_pct}% business travel
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-200">
                        {seg.size.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-400">
                        {seg.share_pct}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-300">
                        {seg.avg_age}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-200">
                        ₹{seg.avg_fare.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-slate-200">
                        {seg.avg_rating.toFixed(2)} / 5
                      </td>
                      <td className={`py-3 pl-3 text-right font-mono-tabular font-semibold ${satTone}`}>
                        {seg.satisfaction_rate}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Silhouette Cluster Validation
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 mb-5">
              Evaluated across k = 2 to 6 clusters; k = 4 selected for actionable segment separation
            </p>

            <div className="space-y-3">
              {silhouette.map((pt) => {
                const widthPct = Math.max(8, Math.min(100, (pt.score / 0.45) * 100));
                return (
                  <div key={pt.k} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={
                          pt.selected
                            ? 'font-semibold text-sky-400'
                            : 'text-slate-300'
                        }
                      >
                        k = {pt.k} {pt.selected ? '· Deployed' : ''}
                      </span>
                      <span className="font-mono-tabular text-slate-200">
                        {pt.score.toFixed(3)}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-800 rounded-sm overflow-hidden">
                      <div
                        className={`h-full rounded-sm ${
                          pt.selected ? 'bg-sky-500' : 'bg-slate-600'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-slate-500 border-t border-slate-800 pt-3 mt-5 leading-relaxed">
            While k = 2 maximizes raw silhouette distance, four clusters separate high-fare international travellers, corporate frequent flyers, economy business commuters, and price-sensitive leisure flyers.
          </p>
        </div>
      </div>

      {/* Routes Ranking Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Route Satisfaction Ranking (Lowest to Highest)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              12 Indian domestic and international sectors aggregated by route in MongoDB & Hive ORC
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono-tabular">$sort: satisfaction_rate ASC</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Rank</th>
                <th className="py-2.5 px-3 font-medium">Route</th>
                <th className="py-2.5 px-3 font-medium text-right">Passengers</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Delay</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Fare</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Rating</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Revenue</th>
                <th className="py-2.5 pl-3 font-medium text-right">Satisfaction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {routes.map((r, idx) => {
                const satColor =
                  r.satisfaction_rate < 50
                    ? 'text-rose-400'
                    : r.satisfaction_rate < 56
                    ? 'text-amber-400'
                    : 'text-emerald-400';
                return (
                  <tr key={r.route} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-mono-tabular text-slate-500">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular font-semibold text-slate-100">
                      {r.route}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                      {r.passengers.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                      {r.avg_delay} min
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                      ₹{r.avg_fare.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                      {r.avg_rating.toFixed(2)} / 5
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300">
                      ₹{(r.revenue / 100000).toFixed(1)} L
                    </td>
                    <td className={`py-2.5 pl-3 text-right font-mono-tabular font-semibold ${satColor}`}>
                      {r.satisfaction_rate}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
