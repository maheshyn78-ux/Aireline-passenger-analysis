import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import type { PassengerJourney } from '../types/analytics';

interface PassengerPageResponse {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  rows: PassengerJourney[];
}

const ROUTES = [
  'All',
  'DEL-BOM',
  'BLR-DEL',
  'HYD-BLR',
  'CCU-DEL',
  'PNQ-BLR',
  'GOI-BOM',
  'AMD-DEL',
  'MAA-SIN',
  'BOM-DXB',
  'COK-DXB',
  'HYD-SIN',
  'DEL-LHR',
];

export function PassengerBrowserView() {
  const [data, setData] = useState<PassengerPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [travelClass, setTravelClass] = useState('All');
  const [satisfaction, setSatisfaction] = useState('All');
  const [route, setRoute] = useState('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<PassengerJourney | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const fetchPage = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: '18',
          travel_class: travelClass,
          satisfaction,
          route,
          search,
        });
        const res = await fetch(`/api/passengers?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          setData(await res.json());
        }
      } catch {
        // ignore abort
      } finally {
        setLoading(false);
      }
    };
    fetchPage();
    return () => controller.abort();
  }, [page, travelClass, satisfaction, route, search]);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search PAX-100001..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8 pr-3 py-2 bg-[#090D16] border border-slate-700 rounded text-slate-100 font-mono-tabular w-48 focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={travelClass}
            onChange={(e) => {
              setTravelClass(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by travel class"
            className="bg-[#090D16] border border-slate-700 rounded px-3 py-2 text-slate-100"
          >
            <option value="All">All Classes</option>
            <option value="Business">Business</option>
            <option value="Eco Plus">Eco Plus</option>
            <option value="Economy">Economy</option>
          </select>

          <select
            value={satisfaction}
            onChange={(e) => {
              setSatisfaction(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by satisfaction"
            className="bg-[#090D16] border border-slate-700 rounded px-3 py-2 text-slate-100"
          >
            <option value="All">All Outcomes</option>
            <option value="satisfied">Satisfied</option>
            <option value="dissatisfied">Dissatisfied</option>
          </select>

          <select
            value={route}
            onChange={(e) => {
              setRoute(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by route"
            className="bg-[#090D16] border border-slate-700 rounded px-3 py-2 text-slate-100"
          >
            {ROUTES.map((r) => (
              <option key={r} value={r}>
                {r === 'All' ? 'All Routes' : r}
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-400 font-mono-tabular">
          {data ? `${data.total.toLocaleString()} matching documents` : 'Loading...'}
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-[#0D1320]">
                <th className="py-2.5 px-4 font-medium">Passenger ID</th>
                <th className="py-2.5 px-3 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Route</th>
                <th className="py-2.5 px-3 font-medium">Class</th>
                <th className="py-2.5 px-3 font-medium">Purpose & Loyalty</th>
                <th className="py-2.5 px-3 font-medium">Segment</th>
                <th className="py-2.5 px-3 font-medium text-right">Delay</th>
                <th className="py-2.5 px-3 font-medium text-right">Fare</th>
                <th className="py-2.5 px-3 font-medium text-right">Rating</th>
                <th className="py-2.5 px-4 font-medium text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading && !data ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={10} className="py-3 px-4">
                      <div className="h-4 bg-slate-800/60 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : data && data.rows.length > 0 ? (
                data.rows.map((p) => (
                  <tr
                    key={p.passenger_id}
                    onClick={() => setSelected(p)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono-tabular font-medium text-sky-400 whitespace-nowrap">
                      {p.passenger_id}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-slate-300 whitespace-nowrap">
                      {p.travel_date}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-slate-200 whitespace-nowrap">
                      {p.route}
                    </td>
                    <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
                      {p.travel_class}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      {p.travel_purpose} · {p.loyalty === 'Loyal Customer' ? 'Loyal' : 'Disloyal'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300 truncate max-w-[180px]">
                      {p.segment}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-300 whitespace-nowrap">
                      {p.departure_delay}m
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-200 whitespace-nowrap">
                      ₹{p.fare_inr.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-200">
                      {p.avg_rating.toFixed(2)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-medium whitespace-nowrap ${
                        p.satisfaction === 'satisfied' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {p.satisfaction === 'satisfied' ? 'Satisfied' : 'Dissatisfied'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No passenger journeys match the active filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {data && (
          <div className="border-t border-slate-800 px-4 py-3 flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono-tabular">
              Page {data.page} of {data.total_pages.toLocaleString()}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={data.page <= 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <button
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                disabled={data.page >= data.total_pages}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded transition-colors cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Passenger Document Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex justify-end"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-md bg-[#111827] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <span className="font-mono-tabular text-xs text-sky-400">
                  {selected.passenger_id}
                </span>
                <h3 className="text-lg font-semibold text-slate-100 mt-0.5">
                  {selected.route} · {selected.travel_class}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selected.travel_date} · {selected.route_type} · {selected.booking_channel}
                </p>
              </div>
              <button
                onClick={() => setSelected(null)}
                aria-label="Close passenger drawer"
                className="p-1.5 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">Outcome</span>
                <span
                  className={`font-semibold ${
                    selected.satisfaction === 'satisfied' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {selected.satisfaction === 'satisfied' ? 'Satisfied' : 'Dissatisfied'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">K-Means Segment</span>
                <span className="text-slate-200">{selected.segment}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Demographics</span>
                <span className="text-slate-200">
                  {selected.gender}, {selected.age} yrs
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Fare & Distance</span>
                <span className="text-slate-200 font-mono-tabular">
                  ₹{selected.fare_inr.toLocaleString('en-IN')} · {selected.flight_distance} km
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Departure / Arrival Delay</span>
                <span className="text-slate-200 font-mono-tabular">
                  {selected.departure_delay}m / {selected.arrival_delay}m
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Loyalty</span>
                <span className="text-slate-200">
                  {selected.loyalty === 'Loyal Customer' ? 'Loyal Customer' : 'Disloyal Customer'}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">SERVQUAL 10 Service Ratings</span>
                <span className="font-mono-tabular text-sky-400">
                  Mean {selected.avg_rating} / 5
                </span>
              </div>
              {(
                [
                  ['Online Boarding', selected.online_boarding],
                  ['In-Flight Entertainment', selected.inflight_entertainment],
                  ['Seat Comfort', selected.seat_comfort],
                  ['In-Flight Wi-Fi', selected.inflight_wifi],
                  ['Cabin Cleanliness', selected.cleanliness],
                  ['Food & Drink', selected.food_and_drink],
                  ['Leg Room', selected.leg_room],
                  ['Baggage Handling', selected.baggage_handling],
                  ['Check-In Service', selected.checkin_service],
                  ['On-Board Service', selected.onboard_service],
                ] as [string, number][]
              ).map(([label, val]) => (
                <div key={label} className="flex items-center justify-between text-xs gap-3">
                  <span className="text-slate-400">{label}</span>
                  <div className="flex items-center gap-2 w-36">
                    <div className="h-1.5 flex-1 bg-slate-800 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${val <= 2 ? 'bg-rose-500' : val >= 4 ? 'bg-emerald-500' : 'bg-sky-500'}`}
                        style={{ width: `${(val / 5) * 100}%` }}
                      />
                    </div>
                    <span className="font-mono-tabular text-slate-200 w-6 text-right">{val}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-800 pt-4 text-xs space-y-1">
              <span className="text-slate-500 block">Hive ORC Partition Path</span>
              <code className="block bg-[#090D16] border border-slate-800 rounded p-2 font-mono-tabular text-slate-300 break-all">
                /warehouse/airline_dw.db/passenger_journeys_ext/{selected.hive_partition}
              </code>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
