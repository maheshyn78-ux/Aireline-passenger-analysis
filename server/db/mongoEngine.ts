import type {
  MongoCollectionMeta,
  MongoPipelineResponse,
  PassengerJourney,
  SegmentProfile,
} from '../../src/types/analytics.ts';

type Doc = Record<string, unknown>;

function matchesCondition(val: unknown, cond: unknown): boolean {
  if (cond !== null && typeof cond === 'object' && !Array.isArray(cond)) {
    const ops = cond as Record<string, unknown>;
    for (const [op, target] of Object.entries(ops)) {
      if (op === '$eq' && val !== target) return false;
      if (op === '$ne' && val === target) return false;
      if (op === '$gte' && (typeof val !== 'number' || val < (target as number))) return false;
      if (op === '$gt' && (typeof val !== 'number' || val <= (target as number))) return false;
      if (op === '$lte' && (typeof val !== 'number' || val > (target as number))) return false;
      if (op === '$lt' && (typeof val !== 'number' || val >= (target as number))) return false;
      if (op === '$in' && (!Array.isArray(target) || !target.includes(val))) return false;
      if (op === '$regex') {
        const re = new RegExp(String(target), String(ops.$options || 'i'));
        if (!re.test(String(val ?? ''))) return false;
      }
    }
    return true;
  }
  return val === cond;
}

function evalExpr(doc: Doc, expr: unknown): unknown {
  if (typeof expr === 'string' && expr.startsWith('$')) {
    return doc[expr.slice(1)];
  }
  if (typeof expr === 'number' || typeof expr === 'boolean' || expr === null) {
    return expr;
  }
  if (typeof expr === 'object' && expr !== null) {
    const obj = expr as Record<string, unknown>;
    if ('$cond' in obj) {
      const condSpec = obj.$cond as [unknown, unknown, unknown];
      const test = condSpec[0] as Record<string, unknown>;
      let ok = false;
      if (test && '$eq' in test) {
        const [a, b] = test.$eq as [unknown, unknown];
        ok = evalExpr(doc, a) === evalExpr(doc, b);
      } else if (test && '$gte' in test) {
        const [a, b] = test.$gte as [unknown, unknown];
        ok = Number(evalExpr(doc, a)) >= Number(evalExpr(doc, b));
      }
      return ok ? evalExpr(doc, condSpec[1]) : evalExpr(doc, condSpec[2]);
    }
    if ('$multiply' in obj) {
      const arr = obj.$multiply as unknown[];
      return arr.reduce<number>((acc, item) => acc * Number(evalExpr(doc, item) ?? 0), 1);
    }
    if ('$divide' in obj) {
      const [a, b] = obj.$divide as [unknown, unknown];
      const denom = Number(evalExpr(doc, b) ?? 1);
      return denom === 0 ? 0 : Number(evalExpr(doc, a) ?? 0) / denom;
    }
    if ('$round' in obj) {
      const [valExpr, places = 0] = obj.$round as [unknown, number];
      const num = Number(evalExpr(doc, valExpr) ?? 0);
      const factor = Math.pow(10, Number(places));
      return Math.round(num * factor) / factor;
    }
  }
  return expr;
}

export class MongoEngine {
  private passengers: PassengerJourney[] = [];
  private segmentProfiles: SegmentProfile[] = [];

  loadData(passengers: PassengerJourney[], segmentProfiles: SegmentProfile[]) {
    this.passengers = passengers;
    this.segmentProfiles = segmentProfiles;
  }

  getCollectionsMeta(): MongoCollectionMeta[] {
    return [
      {
        database: 'airline_analytics',
        collection: 'passengers',
        document_count: this.passengers.length,
        indexes: [
          { name: '_id_', keys: { _id: 1 } },
          { name: 'idx_passenger_id', keys: { passenger_id: 1 }, unique: true },
          { name: 'idx_travel_date_desc', keys: { travel_date: -1 } },
          { name: 'idx_class_satisfaction', keys: { travel_class: 1, satisfaction: 1 } },
          { name: 'idx_route_month', keys: { route: 1, travel_month: 1 } },
          { name: 'idx_segment', keys: { segment: 1 } },
        ],
      },
      {
        database: 'airline_analytics',
        collection: 'segment_profiles',
        document_count: this.segmentProfiles.length,
        indexes: [
          { name: '_id_', keys: { _id: 1 } },
          { name: 'idx_segment_name', keys: { segment: 1 }, unique: true },
        ],
      },
    ];
  }

  runAggregation(
    collectionName: 'passengers' | 'segment_profiles',
    pipeline: Record<string, unknown>[]
  ): MongoPipelineResponse {
    const start = performance.now();
    const source: Doc[] =
      collectionName === 'passengers'
        ? (this.passengers as unknown as Doc[])
        : (this.segmentProfiles as unknown as Doc[]);

    let docs: Doc[] = source;
    const docsExamined = source.length;

    for (const stage of pipeline) {
      if ('$match' in stage) {
        const query = stage.$match as Record<string, unknown>;
        docs = docs.filter((d) =>
          Object.entries(query).every(([k, cond]) => matchesCondition(d[k], cond))
        );
      } else if ('$group' in stage) {
        const spec = stage.$group as Record<string, unknown>;
        const idExpr = spec._id;
        const groups = new Map<string, { idVal: unknown; items: Doc[] }>();

        for (const d of docs) {
          let idVal: unknown = null;
          let keyStr = '__null__';
          if (idExpr !== null && typeof idExpr === 'object') {
            const composite: Doc = {};
            for (const [k, v] of Object.entries(idExpr as Record<string, unknown>)) {
              composite[k] = evalExpr(d, v);
            }
            idVal = composite;
            keyStr = JSON.stringify(composite);
          } else if (idExpr !== null) {
            idVal = evalExpr(d, idExpr);
            keyStr = String(idVal);
          }
          let bucket = groups.get(keyStr);
          if (!bucket) {
            bucket = { idVal, items: [] };
            groups.set(keyStr, bucket);
          }
          bucket.items.push(d);
        }

        const out: Doc[] = [];
        for (const { idVal, items } of groups.values()) {
          const row: Doc = { _id: idVal };
          for (const [field, accSpec] of Object.entries(spec)) {
            if (field === '_id') continue;
            const acc = accSpec as Record<string, unknown>;
            if ('$sum' in acc) {
              let s = 0;
              for (const item of items) s += Number(evalExpr(item, acc.$sum) ?? 0);
              row[field] = s;
            } else if ('$avg' in acc) {
              let s = 0;
              for (const item of items) s += Number(evalExpr(item, acc.$avg) ?? 0);
              row[field] = items.length > 0 ? s / items.length : 0;
            } else if ('$min' in acc) {
              let m = Infinity;
              for (const item of items) {
                const v = Number(evalExpr(item, acc.$min));
                if (v < m) m = v;
              }
              row[field] = m;
            } else if ('$max' in acc) {
              let m = -Infinity;
              for (const item of items) {
                const v = Number(evalExpr(item, acc.$max));
                if (v > m) m = v;
              }
              row[field] = m;
            }
          }
          out.push(row);
        }
        docs = out;
      } else if ('$bucket' in stage) {
        const spec = stage.$bucket as {
          groupBy: string;
          boundaries: number[];
          default?: string;
          output: Record<string, Record<string, unknown>>;
        };
        const boundaries = spec.boundaries;
        const buckets = new Map<string | number, Doc[]>();
        for (let i = 0; i < boundaries.length - 1; i++) {
          buckets.set(boundaries[i], []);
        }
        if (spec.default) buckets.set(spec.default, []);

        for (const d of docs) {
          const val = Number(evalExpr(d, spec.groupBy));
          let placed = false;
          for (let i = 0; i < boundaries.length - 1; i++) {
            if (val >= boundaries[i] && val < boundaries[i + 1]) {
              buckets.get(boundaries[i])!.push(d);
              placed = true;
              break;
            }
          }
          if (!placed && spec.default) {
            buckets.get(spec.default)!.push(d);
          }
        }

        const out: Doc[] = [];
        for (const [bKey, items] of buckets.entries()) {
          if (items.length === 0) continue;
          const row: Doc = { _id: bKey };
          for (const [field, acc] of Object.entries(spec.output)) {
            if ('$sum' in acc) {
              let s = 0;
              for (const item of items) s += Number(evalExpr(item, acc.$sum) ?? 0);
              row[field] = s;
            } else if ('$avg' in acc) {
              let s = 0;
              for (const item of items) s += Number(evalExpr(item, acc.$avg) ?? 0);
              row[field] = items.length > 0 ? s / items.length : 0;
            }
          }
          out.push(row);
        }
        docs = out;
      } else if ('$project' in stage) {
        const spec = stage.$project as Record<string, unknown>;
        docs = docs.map((d) => {
          const next: Doc = {};
          const includeId = spec._id !== 0;
          if (includeId && '_id' in d && !('_id' in spec)) next._id = d._id;
          for (const [k, expr] of Object.entries(spec)) {
            if (k === '_id' && expr === 0) continue;
            if (expr === 1) next[k] = d[k];
            else next[k] = evalExpr(d, expr);
          }
          return next;
        });
      } else if ('$sort' in stage) {
        const spec = stage.$sort as Record<string, 1 | -1>;
        const entries = Object.entries(spec);
        docs = [...docs].sort((a, b) => {
          for (const [field, dir] of entries) {
            const va = a[field];
            const vb = b[field];
            if (va === vb) continue;
            if (typeof va === 'number' && typeof vb === 'number') {
              return (va - vb) * dir;
            }
            return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
          }
          return 0;
        });
      } else if ('$limit' in stage) {
        docs = docs.slice(0, Number(stage.$limit));
      }
    }

    const executionMs = Number((performance.now() - start).toFixed(2));
    return {
      collection: collectionName,
      pipeline,
      execution_ms: executionMs,
      docs_examined: docsExamined,
      results: docs,
    };
  }

  getSummary() {
    const res = this.runAggregation('passengers', [
      {
        $group: {
          _id: null,
          total_passengers: { $sum: 1 },
          satisfied_count: { $sum: '$satisfied_binary' },
          total_revenue_inr: { $sum: '$fare_inr' },
          avg_departure_delay: { $avg: '$departure_delay' },
          avg_service_rating: { $avg: '$avg_rating' },
          avg_age: { $avg: '$age' },
          avg_distance_km: { $avg: '$flight_distance' },
        },
      },
    ]);
    const row = res.results[0] || {};
    const total = Number(row.total_passengers || 0);
    const sat = Number(row.satisfied_count || 0);
    return {
      total_passengers: total,
      satisfied_count: sat,
      dissatisfied_count: total - sat,
      satisfaction_rate: total > 0 ? Number(((sat / total) * 100).toFixed(1)) : 0,
      avg_departure_delay: Number(Number(row.avg_departure_delay || 0).toFixed(1)),
      total_revenue_inr: Math.round(Number(row.total_revenue_inr || 0)),
      avg_service_rating: Number(Number(row.avg_service_rating || 0).toFixed(2)),
      avg_age: Number(Number(row.avg_age || 0).toFixed(1)),
      avg_distance_km: Math.round(Number(row.avg_distance_km || 0)),
      routes_count: 12,
      months_count: 12,
    };
  }

  getMonthlyTrend() {
    return this.runAggregation('passengers', [
      {
        $group: {
          _id: '$travel_month',
          passengers: { $sum: 1 },
          satisfied: { $sum: '$satisfied_binary' },
          avg_delay: { $avg: '$departure_delay' },
          revenue: { $sum: '$fare_inr' },
        },
      },
      {
        $project: {
          month: '$_id',
          passengers: 1,
          satisfied: 1,
          satisfaction_rate: {
            $round: [{ $multiply: [{ $divide: ['$satisfied', '$passengers'] }, 100] }, 1],
          },
          avg_delay: { $round: ['$avg_delay', 1] },
          revenue: 1,
          _id: 0,
        },
      },
      { $sort: { month: 1 } },
    ]).results;
  }

  getByDimension(field: 'travel_class' | 'booking_channel' | 'travel_purpose' | 'loyalty') {
    return this.runAggregation('passengers', [
      {
        $group: {
          _id: `$${field}`,
          passengers: { $sum: 1 },
          satisfied: { $sum: '$satisfied_binary' },
          avg_fare: { $avg: '$fare_inr' },
          avg_rating: { $avg: '$avg_rating' },
        },
      },
      {
        $project: {
          label: '$_id',
          passengers: 1,
          satisfied: 1,
          satisfaction_rate: {
            $round: [{ $multiply: [{ $divide: ['$satisfied', '$passengers'] }, 100] }, 1],
          },
          avg_fare: { $round: ['$avg_fare', 0] },
          avg_rating: { $round: ['$avg_rating', 2] },
          _id: 0,
        },
      },
      { $sort: { satisfaction_rate: -1 } },
    ]).results;
  }

  getAgeGroups() {
    const raw = this.runAggregation('passengers', [
      {
        $bucket: {
          groupBy: '$age',
          boundaries: [18, 25, 35, 45, 55, 65, 120],
          default: 'Other',
          output: {
            passengers: { $sum: 1 },
            satisfied: { $sum: '$satisfied_binary' },
            avg_rating: { $avg: '$avg_rating' },
          },
        },
      },
    ]).results;

    const labels: Record<number, string> = {
      18: '18–24',
      25: '25–34',
      35: '35–44',
      45: '45–54',
      55: '55–64',
      65: '65+',
    };

    return raw.map((r) => {
      const p = Number(r.passengers || 0);
      const s = Number(r.satisfied || 0);
      return {
        label: labels[Number(r._id)] || String(r._id),
        passengers: p,
        satisfied: s,
        satisfaction_rate: p > 0 ? Number(((s / p) * 100).toFixed(1)) : 0,
        avg_rating: Number(Number(r.avg_rating || 0).toFixed(2)),
      };
    });
  }

  getDelayBands() {
    const raw = this.runAggregation('passengers', [
      {
        $bucket: {
          groupBy: '$departure_delay',
          boundaries: [0, 1, 16, 46, 120, 999],
          default: '120+',
          output: {
            passengers: { $sum: 1 },
            satisfied: { $sum: '$satisfied_binary' },
          },
        },
      },
    ]).results;

    const labels: Record<number, string> = {
      0: 'On Time (0m)',
      1: '1–15m',
      16: '16–45m',
      46: '46–119m',
      120: '120m+',
    };

    return raw.map((r) => {
      const p = Number(r.passengers || 0);
      const s = Number(r.satisfied || 0);
      return {
        label: labels[Number(r._id)] || String(r._id),
        passengers: p,
        satisfied: s,
        satisfaction_rate: p > 0 ? Number(((s / p) * 100).toFixed(1)) : 0,
      };
    });
  }

  getServiceRatingsComparison() {
    const res = this.runAggregation('passengers', [
      {
        $group: {
          _id: '$satisfaction',
          seat_comfort: { $avg: '$seat_comfort' },
          online_boarding: { $avg: '$online_boarding' },
          inflight_entertainment: { $avg: '$inflight_entertainment' },
          inflight_wifi: { $avg: '$inflight_wifi' },
          cleanliness: { $avg: '$cleanliness' },
          food_and_drink: { $avg: '$food_and_drink' },
          leg_room: { $avg: '$leg_room' },
          baggage_handling: { $avg: '$baggage_handling' },
          checkin_service: { $avg: '$checkin_service' },
          onboard_service: { $avg: '$onboard_service' },
        },
      },
    ]).results;

    const sat = res.find((r) => r._id === 'satisfied') || {};
    const dis = res.find((r) => r._id === 'dissatisfied') || {};

    const dims: { key: string; label: string }[] = [
      { key: 'online_boarding', label: 'Online Boarding' },
      { key: 'inflight_entertainment', label: 'Entertainment' },
      { key: 'seat_comfort', label: 'Seat Comfort' },
      { key: 'leg_room', label: 'Leg Room' },
      { key: 'onboard_service', label: 'On-Board Service' },
      { key: 'cleanliness', label: 'Cleanliness' },
      { key: 'baggage_handling', label: 'Baggage Handling' },
      { key: 'checkin_service', label: 'Check-In Service' },
      { key: 'food_and_drink', label: 'Food & Drink' },
      { key: 'inflight_wifi', label: 'In-Flight Wi-Fi' },
    ];

    return dims.map((d) => {
      const sVal = Number(Number(sat[d.key] || 0).toFixed(2));
      const dVal = Number(Number(dis[d.key] || 0).toFixed(2));
      return {
        dimension: d.label,
        satisfied: sVal,
        dissatisfied: dVal,
        gap: Number((sVal - dVal).toFixed(2)),
      };
    });
  }

  getRoutesRanking() {
    return this.runAggregation('passengers', [
      {
        $group: {
          _id: '$route',
          passengers: { $sum: 1 },
          satisfied: { $sum: '$satisfied_binary' },
          avg_delay: { $avg: '$departure_delay' },
          avg_fare: { $avg: '$fare_inr' },
          avg_rating: { $avg: '$avg_rating' },
          revenue: { $sum: '$fare_inr' },
        },
      },
      {
        $project: {
          route: '$_id',
          passengers: 1,
          satisfied: 1,
          satisfaction_rate: {
            $round: [{ $multiply: [{ $divide: ['$satisfied', '$passengers'] }, 100] }, 1],
          },
          avg_delay: { $round: ['$avg_delay', 1] },
          avg_fare: { $round: ['$avg_fare', 0] },
          avg_rating: { $round: ['$avg_rating', 2] },
          revenue: 1,
          _id: 0,
        },
      },
      { $sort: { satisfaction_rate: 1 } },
    ]).results;
  }

  browsePassengers(params: {
    page: number;
    limit: number;
    travel_class?: string;
    satisfaction?: string;
    route?: string;
    segment?: string;
    search?: string;
  }) {
    const match: Record<string, unknown> = {};
    if (params.travel_class && params.travel_class !== 'All') {
      match.travel_class = params.travel_class;
    }
    if (params.satisfaction && params.satisfaction !== 'All') {
      match.satisfaction = params.satisfaction;
    }
    if (params.route && params.route !== 'All') {
      match.route = params.route;
    }
    if (params.segment && params.segment !== 'All') {
      match.segment = params.segment;
    }
    if (params.search && params.search.trim().length > 0) {
      match.passenger_id = { $regex: params.search.trim(), $options: 'i' };
    }

    const filtered = this.runAggregation('passengers', [
      ...(Object.keys(match).length > 0 ? [{ $match: match }] : []),
      { $sort: { travel_date: -1, passenger_id: 1 } },
    ]).results;

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / params.limit));
    const safePage = Math.max(1, Math.min(params.page, totalPages));
    const start = (safePage - 1) * params.limit;
    const rows = filtered.slice(start, start + params.limit);

    return {
      page: safePage,
      limit: params.limit,
      total,
      total_pages: totalPages,
      rows,
    };
  }
}
