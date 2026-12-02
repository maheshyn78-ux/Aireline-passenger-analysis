import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Database,
  MapPin,
  RefreshCw,
  Users,
} from 'lucide-react';
import type {
  AtRiskPassenger,
  MLResults,
  SegmentProfile,
  SummaryKPIs,
} from './types/analytics';
import type { MonthlyPoint } from './components/Charts';
import { DataLakeStudioView } from './components/DataLakeStudioView';
import { MLAtRiskView } from './components/MLAtRiskView';
import { OverviewView, type BreakdownsPayload } from './components/OverviewView';
import { PassengerBrowserView } from './components/PassengerBrowserView';
import { RoutesSegmentsView, type RouteMetric } from './components/RoutesSegmentsView';

type TabId = 'overview' | 'routes' | 'ml' | 'datalake' | 'browser';

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview & KPIs', icon: BarChart3 },
  { id: 'routes', label: 'Routes & Segments', icon: MapPin },
  { id: 'ml', label: 'ML & At-Risk Triage', icon: BrainCircuit },
  { id: 'datalake', label: 'MongoDB & Hive Studio', icon: Database },
  { id: 'browser', label: 'Passenger Browser', icon: Users },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<SummaryKPIs | null>(null);
  const [trend, setTrend] = useState<MonthlyPoint[]>([]);
  const [breakdowns, setBreakdowns] = useState<BreakdownsPayload | null>(null);
  const [routes, setRoutes] = useState<RouteMetric[]>([]);
  const [segments, setSegments] = useState<SegmentProfile[]>([]);
  const [ml, setMl] = useState<MLResults | null>(null);
  const [atRisk, setAtRisk] = useState<AtRiskPassenger[]>([]);

  const loadAll = async () => {
    setError(null);
    try {
      const [sumRes, trRes, brRes, rtRes, segRes, mlRes, arRes] = await Promise.all([
        fetch('/api/summary'),
        fetch('/api/trend'),
        fetch('/api/breakdowns'),
        fetch('/api/routes'),
        fetch('/api/segments'),
        fetch('/api/ml'),
        fetch('/api/at-risk?limit=25'),
      ]);

      if (!sumRes.ok || !trRes.ok || !brRes.ok || !rtRes.ok || !segRes.ok || !mlRes.ok || !arRes.ok) {
        throw new Error('Failed to load analytics data from server.');
      }

      setSummary(await sumRes.json());
      setTrend(await trRes.json());
      setBreakdowns(await brRes.json());
      setRoutes(await rtRes.json());
      setSegments(await segRes.json());
      setMl(await mlRes.json());
      setAtRisk(await arRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach backend API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRebuildPipeline = async () => {
    setRebuilding(true);
    try {
      const res = await fetch('/api/pipeline/rebuild', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 25000 }),
      });
      if (res.ok) {
        await loadAll();
      }
    } finally {
      setRebuilding(false);
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex">
      {/* Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0D1320] border-r border-slate-800/90">
        <div className="h-16 px-5 flex items-center border-b border-slate-800/90">
          <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            SkyPulse Analytics
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-600/15 text-sky-400'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/90 space-y-2 text-xs text-slate-400">
          <div className="flex items-center justify-between">
            <span>Operational Store</span>
            <span className="text-emerald-400 font-mono-tabular">MongoDB</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Data Warehouse</span>
            <span className="text-sky-400 font-mono-tabular">Hive ORC</span>
          </div>
          {ml && (
            <div className="flex items-center justify-between">
              <span>Deployed Model</span>
              <span className="text-slate-200 truncate max-w-[115px]">{ml.best_model}</span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary CTA on right */}
        <header className="sticky top-0 z-30 h-16 bg-[#090D16]/95 backdrop-blur border-b border-slate-800/90 px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
              Airline Passenger Behaviour
            </span>
            <span className="text-slate-600 hidden sm:inline">/</span>
            <h1 className="font-display font-semibold text-slate-100 truncate">
              {activeNav.label}
            </h1>
          </div>

          <button
            onClick={handleRebuildPipeline}
            disabled={rebuilding}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
            <span>{rebuilding ? 'Training & Syncing...' : 'Retrain ML & Sync Hive'}</span>
          </button>
        </header>

        {/* Mobile Tab Strip */}
        <div className="lg:hidden border-b border-slate-800 bg-[#0D1320] px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {error ? (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-6 text-sm text-rose-300 flex items-center justify-between gap-4">
              <span>{error}</span>
              <button
                onClick={loadAll}
                className="px-4 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-md cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-28 bg-[#111827] border border-slate-800 rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-80 bg-[#111827] border border-slate-800 rounded-lg animate-pulse flex items-center justify-center text-xs text-slate-500 gap-2">
                <Activity className="w-4 h-4" />
                <span>Initializing MongoDB aggregations, Hive ORC partitions, and ML models...</span>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && summary && breakdowns && (
                <OverviewView summary={summary} trend={trend} breakdowns={breakdowns} />
              )}
              {activeTab === 'routes' && ml && (
                <RoutesSegmentsView
                  routes={routes}
                  segments={segments}
                  silhouette={ml.silhouette_scores}
                />
              )}
              {activeTab === 'ml' && ml && <MLAtRiskView ml={ml} atRisk={atRisk} />}
              {activeTab === 'datalake' && <DataLakeStudioView onSyncDone={loadAll} />}
              {activeTab === 'browser' && <PassengerBrowserView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
