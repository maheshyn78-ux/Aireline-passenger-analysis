import React, { useEffect, useState } from 'react';
import type {
  HiveQueryResponse,
  HiveTableMeta,
  MongoCollectionMeta,
  MongoPipelineResponse,
} from '../types/analytics';

interface PartitionRow {
  partition: string;
  travel_month: string;
  travel_class: string;
  rows: number;
  satisfaction_rate: number;
  revenue_inr: number;
}

const HIVE_PRESETS = [
  {
    label: 'Class & Purpose Summary',
    sql: `SELECT travel_class, travel_purpose, COUNT(*) AS journeys, ROUND(AVG(departure_delay), 1) AS avg_delay, ROUND(AVG(satisfied_binary) * 100, 1) AS sat_pct FROM airline_dw.passenger_journeys_ext GROUP BY travel_class, travel_purpose ORDER BY sat_pct DESC`,
  },
  {
    label: 'Partition-Pruned Economy (2026-10)',
    sql: `SELECT route, COUNT(*) AS passengers, ROUND(AVG(fare_inr), 0) AS avg_fare, ROUND(AVG(avg_rating), 2) AS avg_rating, ROUND(AVG(satisfied_binary) * 100, 1) AS sat_pct FROM airline_dw.passenger_journeys_ext WHERE travel_month = '2026-10' AND travel_class = 'Economy' GROUP BY route ORDER BY sat_pct ASC`,
  },
  {
    label: 'Route Warehouse Mart (ORC)',
    sql: `SELECT route, route_type, total_passengers, avg_distance_km, avg_delay_min, satisfaction_pct, total_revenue_inr FROM airline_dw.route_performance_orc ORDER BY satisfaction_pct ASC LIMIT 12`,
  },
  {
    label: 'Segment Warehouse Summary',
    sql: `SELECT segment, size, avg_fare, avg_rating, avg_delay, satisfaction_rate FROM airline_dw.segment_summary_hive ORDER BY avg_fare DESC`,
  },
];

const MONGO_PRESETS = [
  {
    label: 'Satisfaction by Route Type & Class',
    collection: 'passengers' as const,
    pipeline: [
      {
        $group: {
          _id: { route_type: '$route_type', travel_class: '$travel_class' },
          journeys: { $sum: 1 },
          satisfied: { $sum: '$satisfied_binary' },
          avg_fare: { $avg: '$fare_inr' },
          avg_rating: { $avg: '$avg_rating' },
        },
      },
      {
        $project: {
          group: '$_id',
          journeys: 1,
          satisfaction_pct: {
            $round: [{ $multiply: [{ $divide: ['$satisfied', '$journeys'] }, 100] }, 1],
          },
          avg_fare: { $round: ['$avg_fare', 0] },
          avg_rating: { $round: ['$avg_rating', 2] },
          _id: 0,
        },
      },
      { $sort: { satisfaction_pct: -1 } },
    ],
  },
  {
    label: 'Delayed Economy Cohort (>= 45m)',
    collection: 'passengers' as const,
    pipeline: [
      { $match: { travel_class: 'Economy', departure_delay: { $gte: 45 } } },
      {
        $group: {
          _id: '$route',
          delayed_pax: { $sum: 1 },
          satisfied: { $sum: '$satisfied_binary' },
          avg_delay: { $avg: '$departure_delay' },
        },
      },
      {
        $project: {
          route: '$_id',
          delayed_pax: 1,
          satisfaction_pct: {
            $round: [{ $multiply: [{ $divide: ['$satisfied', '$delayed_pax'] }, 100] }, 1],
          },
          avg_delay: { $round: ['$avg_delay', 1] },
          _id: 0,
        },
      },
      { $sort: { delayed_pax: -1 } },
      { $limit: 8 },
    ],
  },
  {
    label: 'Booking Channel & Loyalty Revenue',
    collection: 'passengers' as const,
    pipeline: [
      {
        $group: {
          _id: { channel: '$booking_channel', loyalty: '$loyalty' },
          bookings: { $sum: 1 },
          total_revenue: { $sum: '$fare_inr' },
          satisfied: { $sum: '$satisfied_binary' },
        },
      },
      {
        $project: {
          segment_key: '$_id',
          bookings: 1,
          total_revenue: 1,
          sat_pct: {
            $round: [{ $multiply: [{ $divide: ['$satisfied', '$bookings'] }, 100] }, 1],
          },
          _id: 0,
        },
      },
      { $sort: { total_revenue: -1 } },
    ],
  },
];

export function DataLakeStudioView({ onSyncDone }: { onSyncDone?: () => void }) {
  const [engineTab, setEngineTab] = useState<'hive' | 'mongo'>('hive');

  // Hive state
  const [hiveTables, setHiveTables] = useState<HiveTableMeta[]>([]);
  const [hivePartitions, setHivePartitions] = useState<PartitionRow[]>([]);
  const [hiveQuery, setHiveQuery] = useState(HIVE_PRESETS[0].sql);
  const [hiveResult, setHiveResult] = useState<HiveQueryResponse | null>(null);
  const [hiveError, setHiveError] = useState<string | null>(null);
  const [hiveRunning, setHiveRunning] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Mongo state
  const [mongoCollections, setMongoCollections] = useState<MongoCollectionMeta[]>([]);
  const [mongoCollection, setMongoCollection] = useState<'passengers' | 'segment_profiles'>('passengers');
  const [mongoPipelineText, setMongoPipelineText] = useState(
    JSON.stringify(MONGO_PRESETS[0].pipeline, null, 2)
  );
  const [mongoResult, setMongoResult] = useState<MongoPipelineResponse | null>(null);
  const [mongoError, setMongoError] = useState<string | null>(null);
  const [mongoRunning, setMongoRunning] = useState(false);

  const loadMetadata = async () => {
    const [hRes, mRes] = await Promise.all([fetch('/api/hive/meta'), fetch('/api/mongo/meta')]);
    if (hRes.ok) {
      const hJson = await hRes.json();
      setHiveTables(hJson.tables || []);
      setHivePartitions(hJson.partitions || []);
    }
    if (mRes.ok) {
      setMongoCollections(await mRes.json());
    }
  };

  const runHive = async (sqlToRun = hiveQuery) => {
    setHiveRunning(true);
    setHiveError(null);
    try {
      const res = await fetch('/api/hive/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: sqlToRun }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHiveError(data.error || 'HiveQL query failed.');
      } else {
        setHiveResult(data);
      }
    } catch (err) {
      setHiveError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setHiveRunning(false);
    }
  };

  const runMongo = async (
    col: 'passengers' | 'segment_profiles' = mongoCollection,
    text: string = mongoPipelineText
  ) => {
    setMongoRunning(true);
    setMongoError(null);
    try {
      const parsed = JSON.parse(text);
      const res = await fetch('/api/mongo/aggregate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collection: col, pipeline: parsed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMongoError(data.error || 'Aggregation failed.');
      } else {
        setMongoResult(data);
      }
    } catch (err) {
      setMongoError(err instanceof Error ? err.message : 'Invalid JSON pipeline.');
    } finally {
      setMongoRunning(false);
    }
  };

  const triggerHiveSync = async () => {
    setSyncMessage(null);
    const res = await fetch('/api/hive/sync', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setSyncMessage(
        `Synced ${data.rows_synced.toLocaleString()} MongoDB documents into ${data.partitions_updated} Hive ORC partitions in ${data.elapsed_ms}ms`
      );
      await loadMetadata();
      onSyncDone?.();
    }
  };

  useEffect(() => {
    loadMetadata();
    runHive(HIVE_PRESETS[0].sql);
    runMongo('passengers', JSON.stringify(MONGO_PRESETS[0].pipeline, null, 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      {/* Sub-navigation Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 bg-[#111827] border border-slate-800 rounded-lg">
          <button
            onClick={() => setEngineTab('hive')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              engineTab === 'hive'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Apache Hive Warehouse (HQL)
          </button>
          <button
            onClick={() => setEngineTab('mongo')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              engineTab === 'mongo'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            MongoDB Aggregation Console
          </button>
        </div>

        <button
          onClick={triggerHiveSync}
          className="px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Sync MongoDB to Hive ORC
        </button>
      </div>

      {syncMessage && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-4 py-2.5 text-xs text-emerald-300">
          {syncMessage}
        </div>
      )}

      {engineTab === 'hive' ? (
        <div className="space-y-6">
          {/* Hive Metastore Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {hiveTables.map((t) => (
              <div
                key={t.table}
                className="bg-[#111827] border border-slate-800 rounded-lg p-4 space-y-2.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                    {t.database}.{t.table}
                  </span>
                  <span className="text-xs text-slate-500">{t.table_type}</span>
                </div>
                <div className="text-xs text-slate-300 flex items-center justify-between font-mono-tabular">
                  <span>{t.row_count.toLocaleString()} rows</span>
                  <span>{t.partition_count} partitions</span>
                </div>
                <div className="text-xs text-slate-400">
                  Format: {t.storage_format}
                </div>
                {t.partition_keys.length > 0 && (
                  <div className="text-xs text-slate-500 font-mono-tabular truncate">
                    PARTITIONED BY ({t.partition_keys.join(', ')})
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* HiveQL Workbench */}
          <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  HiveQL Analytical Query Engine
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Run SQL/HQL across partitioned ORC tables with automatic partition pruning
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {HIVE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => {
                      setHiveQuery(preset.sql);
                      runHive(preset.sql);
                    }}
                    className="px-2.5 py-1.5 text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-300 rounded border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={hiveQuery}
              onChange={(e) => setHiveQuery(e.target.value)}
              rows={3}
              spellCheck={false}
              className="w-full bg-[#090D16] border border-slate-700 rounded-md p-3 text-xs font-mono-tabular text-sky-100 focus:outline-none focus:border-sky-500"
            />

            <div className="flex items-center justify-between gap-4">
              <div className="text-xs text-slate-400 font-mono-tabular">
                {hiveResult
                  ? `${hiveResult.engine} · ${hiveResult.rows_scanned.toLocaleString()} rows scanned · ${hiveResult.execution_ms}ms`
                  : 'Ready'}
              </div>
              <button
                onClick={() => runHive(hiveQuery)}
                disabled={hiveRunning}
                className="px-4 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {hiveRunning ? 'Executing...' : 'Execute HiveQL'}
              </button>
            </div>

            {hiveError && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded p-3 text-xs text-rose-300">
                {hiveError}
              </div>
            )}

            {hiveResult && (
              <div className="space-y-4 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400 font-mono-tabular">
                  {hiveResult.stages.map((st) => (
                    <span key={st.stage}>
                      {st.stage}: <strong className="text-emerald-400 font-medium">{st.status}</strong> ({st.duration_ms}ms)
                    </span>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        {hiveResult.columns.map((col) => (
                          <th key={col} className="py-2 px-3 font-medium font-mono-tabular">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {hiveResult.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-800/30">
                          {hiveResult.columns.map((col) => (
                            <td
                              key={col}
                              className="py-2 px-3 font-mono-tabular text-slate-200 whitespace-nowrap"
                            >
                              {typeof row[col] === 'number'
                                ? Number(row[col]).toLocaleString()
                                : String(row[col] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Hive Partitions Explorer */}
          <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  HDFS Partition Directory (airline_dw.passenger_journeys_ext)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  36 ORC partitions organized by travel_month and travel_class
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono-tabular">
                {hivePartitions.length} partitions
              </span>
            </div>
            <div className="max-h-64 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#111827]">
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Partition Path</th>
                    <th className="py-2 px-3 font-medium text-right">Rows</th>
                    <th className="py-2 px-3 font-medium text-right">Satisfaction</th>
                    <th className="py-2 pl-3 font-medium text-right">Revenue (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {hivePartitions.map((pt) => (
                    <tr key={pt.partition} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-mono-tabular text-slate-300">
                        /{pt.partition}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-200">
                        {pt.rows.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-200">
                        {pt.satisfaction_rate}%
                      </td>
                      <td className="py-2 pl-3 text-right font-mono-tabular text-slate-200">
                        ₹{pt.revenue_inr.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* MongoDB Collections & Indexes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {mongoCollections.map((col) => (
              <div
                key={col.collection}
                className="bg-[#111827] border border-slate-800 rounded-lg p-4 space-y-2.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-400">
                    {col.database}.{col.collection}
                  </span>
                  <span className="font-mono-tabular text-xs text-slate-200">
                    {col.document_count.toLocaleString()} documents
                  </span>
                </div>
                <div className="text-xs text-slate-400 space-y-1">
                  <span className="text-slate-500 block">B-Tree Indexes:</span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-tabular text-slate-300">
                    {col.indexes.map((ix) => (
                      <span key={ix.name}>
                        {ix.name} ({Object.keys(ix.keys).join(', ')})
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* MongoDB Aggregation Console */}
          <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  MongoDB Aggregation Pipeline Runner
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Execute $match, $group, $project, $sort, and $limit stages directly on the document store
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {MONGO_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => {
                      const jsonStr = JSON.stringify(preset.pipeline, null, 2);
                      setMongoCollection(preset.collection);
                      setMongoPipelineText(jsonStr);
                      runMongo(preset.collection, jsonStr);
                    }}
                    className="px-2.5 py-1.5 text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-300 rounded border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6 space-y-3">
                <textarea
                  value={mongoPipelineText}
                  onChange={(e) => setMongoPipelineText(e.target.value)}
                  rows={14}
                  spellCheck={false}
                  className="w-full bg-[#090D16] border border-slate-700 rounded-md p-3 text-xs font-mono-tabular text-emerald-100 focus:outline-none focus:border-sky-500"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    {mongoResult
                      ? `Examined ${mongoResult.docs_examined.toLocaleString()} docs · ${mongoResult.execution_ms}ms`
                      : 'Ready'}
                  </span>
                  <button
                    onClick={() => runMongo(mongoCollection, mongoPipelineText)}
                    disabled={mongoRunning}
                    className="px-4 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {mongoRunning ? 'Running...' : 'Run Aggregation'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                {mongoError ? (
                  <div className="bg-rose-500/10 border border-rose-500/30 rounded p-3 text-xs text-rose-300">
                    {mongoError}
                  </div>
                ) : (
                  <pre className="h-[312px] overflow-auto bg-[#090D16] border border-slate-800 rounded-md p-3 text-xs font-mono-tabular text-slate-200">
                    {mongoResult ? JSON.stringify(mongoResult.results, null, 2) : '[]'}
                  </pre>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
