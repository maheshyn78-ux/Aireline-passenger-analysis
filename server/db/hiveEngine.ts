import type {
  HiveQueryResponse,
  HiveTableMeta,
  PassengerJourney,
  SegmentProfile,
} from '../../src/types/analytics.ts';

interface RouteHiveRow {
  route: string;
  origin: string;
  destination: string;
  route_type: string;
  total_passengers: number;
  satisfied_passengers: number;
  satisfaction_pct: number;
  avg_distance_km: number;
  avg_delay_min: number;
  total_revenue_inr: number;
}

export class HiveEngine {
  private passengers: PassengerJourney[] = [];
  private segmentProfiles: SegmentProfile[] = [];
  private routeRows: RouteHiveRow[] = [];
  private lastEtlSync = new Date().toISOString();

  syncFromMongo(passengers: PassengerJourney[], segmentProfiles: SegmentProfile[]) {
    this.passengers = passengers;
    this.segmentProfiles = segmentProfiles;
    this.lastEtlSync = new Date().toISOString();

    const routeMap = new Map<
      string,
      {
        origin: string;
        destination: string;
        type: string;
        count: number;
        sat: number;
        dist: number;
        delay: number;
        rev: number;
      }
    >();

    for (const p of passengers) {
      let r = routeMap.get(p.route);
      if (!r) {
        r = {
          origin: p.origin,
          destination: p.destination,
          type: p.route_type,
          count: 0,
          sat: 0,
          dist: 0,
          delay: 0,
          rev: 0,
        };
        routeMap.set(p.route, r);
      }
      r.count++;
      r.sat += p.satisfied_binary;
      r.dist += p.flight_distance;
      r.delay += p.departure_delay;
      r.rev += p.fare_inr;
    }

    this.routeRows = [...routeMap.entries()].map(([route, s]) => ({
      route,
      origin: s.origin,
      destination: s.destination,
      route_type: s.type,
      total_passengers: s.count,
      satisfied_passengers: s.sat,
      satisfaction_pct: Number(((s.sat / s.count) * 100).toFixed(1)),
      avg_distance_km: Math.round(s.dist / s.count),
      avg_delay_min: Number((s.delay / s.count).toFixed(1)),
      total_revenue_inr: s.rev,
    }));
  }

  getTablesMeta(): HiveTableMeta[] {
    const partitions = new Set(this.passengers.map((p) => p.hive_partition));
    return [
      {
        database: 'airline_dw',
        table: 'passenger_journeys_ext',
        table_type: 'EXTERNAL_TABLE',
        storage_format: 'ORC (Snappy Compressed)',
        partition_keys: ['travel_month', 'travel_class'],
        partition_count: partitions.size,
        row_count: this.passengers.length,
        hdfs_location: 'hdfs://namenode:8020/warehouse/airline_dw.db/passenger_journeys_ext',
        last_etl_sync: this.lastEtlSync,
        columns: [
          { name: 'passenger_id', type: 'STRING', comment: 'Unique passenger journey ID' },
          { name: 'route', type: 'STRING', comment: 'Origin-Destination IATA pair' },
          { name: 'route_type', type: 'STRING', comment: 'Domestic or International' },
          { name: 'travel_purpose', type: 'STRING', comment: 'Business travel or Personal travel' },
          { name: 'loyalty', type: 'STRING', comment: 'Customer loyalty tier' },
          { name: 'booking_channel', type: 'STRING', comment: 'Acquisition booking channel' },
          { name: 'age', type: 'INT', comment: 'Passenger age in years' },
          { name: 'flight_distance', type: 'INT', comment: 'Flight sector distance in km' },
          { name: 'departure_delay', type: 'INT', comment: 'Departure delay in minutes' },
          { name: 'fare_inr', type: 'DECIMAL(10,2)', comment: 'Ticket fare in INR' },
          { name: 'avg_rating', type: 'DOUBLE', comment: 'Mean SERVQUAL 10-item rating' },
          { name: 'online_boarding', type: 'TINYINT', comment: 'Online boarding rating (1-5)' },
          { name: 'satisfaction', type: 'STRING', comment: 'satisfied | dissatisfied' },
          { name: 'satisfied_binary', type: 'TINYINT', comment: '1 if satisfied else 0' },
          { name: 'segment', type: 'STRING', comment: 'K-Means behavioural segment' },
          { name: 'travel_month', type: 'STRING', comment: 'Partition key (YYYY-MM)' },
          { name: 'travel_class', type: 'STRING', comment: 'Partition key (Business/Eco Plus/Economy)' },
        ],
      },
      {
        database: 'airline_dw',
        table: 'route_performance_orc',
        table_type: 'MANAGED_TABLE',
        storage_format: 'ORC (Bucketed by route, 4 buckets)',
        partition_keys: ['route_type'],
        partition_count: 2,
        row_count: this.routeRows.length,
        hdfs_location: 'hdfs://namenode:8020/warehouse/airline_dw.db/route_performance_orc',
        last_etl_sync: this.lastEtlSync,
        columns: [
          { name: 'route', type: 'STRING', comment: 'Route code' },
          { name: 'route_type', type: 'STRING', comment: 'Partition key (Domestic/International)' },
          { name: 'total_passengers', type: 'BIGINT', comment: 'Total journeys' },
          { name: 'satisfied_passengers', type: 'BIGINT', comment: 'Satisfied count' },
          { name: 'satisfaction_pct', type: 'DOUBLE', comment: 'Satisfaction percentage' },
          { name: 'avg_distance_km', type: 'INT', comment: 'Mean distance' },
          { name: 'avg_delay_min', type: 'DOUBLE', comment: 'Mean departure delay' },
          { name: 'total_revenue_inr', type: 'BIGINT', comment: 'Total fare revenue in INR' },
        ],
      },
      {
        database: 'airline_dw',
        table: 'segment_summary_hive',
        table_type: 'MANAGED_TABLE',
        storage_format: 'PARQUET',
        partition_keys: [],
        partition_count: 1,
        row_count: this.segmentProfiles.length,
        hdfs_location: 'hdfs://namenode:8020/warehouse/airline_dw.db/segment_summary_hive',
        last_etl_sync: this.lastEtlSync,
        columns: [
          { name: 'segment', type: 'STRING', comment: 'K-Means segment label' },
          { name: 'size', type: 'BIGINT', comment: 'Passenger count' },
          { name: 'avg_fare', type: 'DOUBLE', comment: 'Mean fare in INR' },
          { name: 'avg_rating', type: 'DOUBLE', comment: 'Mean service rating' },
          { name: 'avg_delay', type: 'DOUBLE', comment: 'Mean departure delay' },
          { name: 'satisfaction_rate', type: 'DOUBLE', comment: 'Satisfaction rate (%)' },
        ],
      },
    ];
  }

  getPartitionsSummary() {
    const map = new Map<
      string,
      { travel_month: string; travel_class: string; rows: number; satisfied: number; revenue: number }
    >();
    for (const p of this.passengers) {
      const key = p.hive_partition;
      let item = map.get(key);
      if (!item) {
        item = {
          travel_month: p.travel_month,
          travel_class: p.travel_class,
          rows: 0,
          satisfied: 0,
          revenue: 0,
        };
        map.set(key, item);
      }
      item.rows++;
      item.satisfied += p.satisfied_binary;
      item.revenue += p.fare_inr;
    }

    return [...map.entries()]
      .map(([partition, s]) => ({
        partition,
        travel_month: s.travel_month,
        travel_class: s.travel_class,
        rows: s.rows,
        satisfaction_rate: Number(((s.satisfied / s.rows) * 100).toFixed(1)),
        revenue_inr: s.revenue,
      }))
      .sort((a, b) => a.partition.localeCompare(b.partition));
  }

  executeHiveQL(rawQuery: string): HiveQueryResponse {
    const t0 = performance.now();
    const cleaned = rawQuery.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim().replace(/;$/, '');

    // Parse SELECT ... FROM ... [WHERE ...] [GROUP BY ...] [ORDER BY ...] [LIMIT ...]
    const match = cleaned.match(
      /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z0-9_.]+)(?:\s+WHERE\s+(.+?))?(?:\s+GROUP\s+BY\s+(.+?))?(?:\s+ORDER\s+BY\s+(.+?))?(?:\s+LIMIT\s+(\d+))?$/i
    );

    if (!match) {
      throw new Error(
        'Invalid HiveQL syntax. Expected: SELECT <columns> FROM airline_dw.<table> [WHERE ...] [GROUP BY ...] [ORDER BY ...] [LIMIT n]'
      );
    }

    const [, selectClause, tableNameRaw, whereClause, groupByClause, orderByClause, limitStr] = match;
    const tableName = tableNameRaw.replace(/^airline_dw\./i, '').toLowerCase();

    let rows: Record<string, unknown>[];
    let totalPartitions = 1;
    let partitionsScanned = 1;

    if (tableName === 'passenger_journeys_ext') {
      rows = this.passengers as unknown as Record<string, unknown>[];
      totalPartitions = 36;
      partitionsScanned = 36;
    } else if (tableName === 'route_performance_orc') {
      rows = this.routeRows as unknown as Record<string, unknown>[];
      totalPartitions = 2;
      partitionsScanned = 2;
    } else if (tableName === 'segment_summary_hive') {
      rows = this.segmentProfiles as unknown as Record<string, unknown>[];
    } else {
      throw new Error(`Hive table "${tableNameRaw}" not found in metastore airline_dw.`);
    }

    // Apply WHERE filtering & partition pruning tracking
    if (whereClause) {
      const conditions = whereClause.split(/\s+AND\s+/i);
      for (const cond of conditions) {
        const eqMatch = cond.match(/^([a-zA-Z0-9_]+)\s*(=|!=|>=|<=|>|<)\s*(.+)$/);
        if (eqMatch) {
          const [, col, op, rawVal] = eqMatch;
          const valClean = rawVal.trim().replace(/^['"]|['"]$/g, '');
          const numVal = Number(valClean);

          if (tableName === 'passenger_journeys_ext') {
            if (col === 'travel_month' && op === '=') {
              partitionsScanned = Math.max(1, Math.round(partitionsScanned / 12));
            }
            if (col === 'travel_class' && op === '=') {
              partitionsScanned = Math.max(1, Math.round(partitionsScanned / 3));
            }
          }

          rows = rows.filter((r) => {
            const cell = r[col];
            if (op === '=') return String(cell) === valClean;
            if (op === '!=') return String(cell) !== valClean;
            if (op === '>') return Number(cell) > numVal;
            if (op === '>=') return Number(cell) >= numVal;
            if (op === '<') return Number(cell) < numVal;
            if (op === '<=') return Number(cell) <= numVal;
            return true;
          });
        }
      }
    }

    const rowsScanned = rows.length;

    // Split top-level SELECT expressions ignoring commas inside parentheses
    const selectItems: string[] = [];
    let depth = 0;
    let current = '';
    for (const ch of selectClause) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        selectItems.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) selectItems.push(current.trim());

    const parseSelectItem = (exprRaw: string) => {
      const asMatch = exprRaw.match(/^(.+?)\s+AS\s+([a-zA-Z0-9_]+)$/i);
      const expr = (asMatch ? asMatch[1] : exprRaw).trim();
      const alias = (asMatch ? asMatch[2] : exprRaw).trim().replace(/[^a-zA-Z0-9_]/g, '_');
      return { expr, alias };
    };

    const parsedSelects = selectItems.map(parseSelectItem);
    const hasAggregates = parsedSelects.some((s) =>
      /\b(COUNT|AVG|SUM|MIN|MAX)\s*\(/i.test(s.expr)
    );

    const evalAggregateExpr = (expr: string, groupRows: Record<string, unknown>[]): number | string => {
      // Support ROUND(inner, decimals)
      const roundMatch = expr.match(/^ROUND\s*\((.+),\s*(\d+)\s*\)$/i);
      if (roundMatch) {
        const innerVal = Number(evalAggregateExpr(roundMatch[1].trim(), groupRows));
        const factor = Math.pow(10, Number(roundMatch[2]));
        return Math.round(innerVal * factor) / factor;
      }

      // Support simple arithmetic like AVG(satisfied_binary) * 100
      const mulMatch = expr.match(/^(.+)\s*\*\s*(\d+(?:\.\d+)?)$/);
      if (mulMatch && /\b(COUNT|AVG|SUM)\b/i.test(mulMatch[1])) {
        return Number(evalAggregateExpr(mulMatch[1].trim(), groupRows)) * Number(mulMatch[2]);
      }

      if (/^COUNT\s*\(\s*\*\s*\)$/i.test(expr)) {
        return groupRows.length;
      }

      const fnMatch = expr.match(/^(AVG|SUM|MIN|MAX|COUNT)\s*\(\s*([a-zA-Z0-9_]+)\s*\)$/i);
      if (fnMatch) {
        const fn = fnMatch[1].toUpperCase();
        const col = fnMatch[2];
        if (fn === 'COUNT') return groupRows.length;
        if (fn === 'SUM') {
          return groupRows.reduce((acc, r) => acc + Number(r[col] ?? 0), 0);
        }
        if (fn === 'AVG') {
          const sum = groupRows.reduce((acc, r) => acc + Number(r[col] ?? 0), 0);
          return groupRows.length > 0 ? sum / groupRows.length : 0;
        }
        if (fn === 'MIN') {
          return Math.min(...groupRows.map((r) => Number(r[col] ?? 0)));
        }
        if (fn === 'MAX') {
          return Math.max(...groupRows.map((r) => Number(r[col] ?? 0)));
        }
      }

      // Otherwise column value from first row in group
      const val = groupRows[0]?.[expr];
      return typeof val === 'number' || typeof val === 'string' ? val : String(val ?? '');
    };

    let resultRows: Record<string, string | number>[] = [];

    if (groupByClause || hasAggregates) {
      const groupCols = groupByClause
        ? groupByClause.split(',').map((c) => c.trim())
        : [];
      const groups = new Map<string, Record<string, unknown>[]>();

      for (const r of rows) {
        const key = groupCols.map((c) => String(r[c] ?? '')).join('||');
        let bucket = groups.get(key);
        if (!bucket) {
          bucket = [];
          groups.set(key, bucket);
        }
        bucket.push(r);
      }

      for (const groupRows of groups.values()) {
        const outRow: Record<string, string | number> = {};
        for (const { expr, alias } of parsedSelects) {
          const keyName = expr.match(/^[a-zA-Z0-9_]+$/) && alias === expr ? expr : alias;
          outRow[keyName] = evalAggregateExpr(expr, groupRows);
        }
        resultRows.push(outRow);
      }
    } else if (selectClause.trim() === '*') {
      resultRows = rows.slice(0, 100).map((r) => {
        const clean: Record<string, string | number> = {};
        for (const [k, v] of Object.entries(r)) {
          if (typeof v === 'string' || typeof v === 'number') clean[k] = v;
        }
        return clean;
      });
    } else {
      resultRows = rows.map((r) => {
        const outRow: Record<string, string | number> = {};
        for (const { expr, alias } of parsedSelects) {
          const v = r[expr];
          outRow[alias] = typeof v === 'string' || typeof v === 'number' ? v : String(v ?? '');
        }
        return outRow;
      });
    }

    if (orderByClause) {
      const parts = orderByClause.trim().split(/\s+/);
      const sortCol = parts[0];
      const dir = (parts[1] || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
      resultRows.sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
        return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
      });
    }

    const limit = limitStr ? Number(limitStr) : 100;
    resultRows = resultRows.slice(0, limit);

    const columns = resultRows.length > 0 ? Object.keys(resultRows[0]) : parsedSelects.map((s) => s.alias);
    const totalMs = Number((performance.now() - t0).toFixed(2));
    const mapMs = Math.max(1, Number((totalMs * 0.55).toFixed(2)));
    const redMs = Math.max(0.5, Number((totalMs * 0.45).toFixed(2)));

    return {
      query: cleaned,
      engine: `Apache Hive 4.0 · Tez Vectorized DAG (${partitionsScanned}/${totalPartitions} partitions)`,
      partitions_scanned: partitionsScanned,
      rows_scanned: rowsScanned,
      execution_ms: totalMs,
      stages: [
        { stage: 'Map 1 (ORC Predicate Pushdown & Scan)', status: 'SUCCEEDED', duration_ms: mapMs },
        { stage: 'Reducer 2 (Shuffle & Aggregation)', status: 'SUCCEEDED', duration_ms: redMs },
      ],
      columns,
      rows: resultRows,
    };
  }
}
