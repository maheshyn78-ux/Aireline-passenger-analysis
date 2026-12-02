import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { generatePassengerDataset } from './server/data/generator.ts';
import { HiveEngine } from './server/db/hiveEngine.ts';
import { MongoEngine } from './server/db/mongoEngine.ts';
import { trainAndSegmentPipeline, type TrainedRuntimeModel } from './server/ml/pipeline.ts';
import type { PassengerJourney } from './src/types/analytics.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const mongo = new MongoEngine();
const hive = new HiveEngine();

let passengers: PassengerJourney[] = [];
let runtimeModel: TrainedRuntimeModel;

function initializeSystem(count = 25000, seed = 202607) {
  const t0 = performance.now();
  passengers = generatePassengerDataset(count, seed);
  runtimeModel = trainAndSegmentPipeline(passengers);
  mongo.loadData(passengers, runtimeModel.segmentProfiles);
  hive.syncFromMongo(passengers, runtimeModel.segmentProfiles);
  const elapsed = Math.round(performance.now() - t0);
  console.log(
    `[Analytics Engine] Initialized ${passengers.length} journeys, trained 4 ML models (best: ${runtimeModel.results.best_model}), synced MongoDB + Hive ORC in ${elapsed}ms`
  );
  return elapsed;
}

initializeSystem();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/summary', (_req, res) => {
    res.json(mongo.getSummary());
  });

  app.get('/api/trend', (_req, res) => {
    res.json(mongo.getMonthlyTrend());
  });

  app.get('/api/breakdowns', (_req, res) => {
    res.json({
      by_class: mongo.getByDimension('travel_class'),
      by_channel: mongo.getByDimension('booking_channel'),
      by_purpose: mongo.getByDimension('travel_purpose'),
      by_loyalty: mongo.getByDimension('loyalty'),
      by_age: mongo.getAgeGroups(),
      by_delay: mongo.getDelayBands(),
      service_ratings: mongo.getServiceRatingsComparison(),
    });
  });

  app.get('/api/routes', (_req, res) => {
    res.json(mongo.getRoutesRanking());
  });

  app.get('/api/segments', (_req, res) => {
    res.json(runtimeModel.segmentProfiles);
  });

  app.get('/api/ml', (_req, res) => {
    res.json(runtimeModel.results);
  });

  app.get('/api/at-risk', (req, res) => {
    const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 25));
    res.json(runtimeModel.atRiskPassengers.slice(0, limit));
  });

  app.post('/api/ml/predict', (req, res) => {
    try {
      const body = req.body as Partial<PassengerJourney>;
      const ratings = [
        Number(body.seat_comfort ?? 3),
        Number(body.online_boarding ?? 3),
        Number(body.inflight_entertainment ?? 3),
        Number(body.inflight_wifi ?? 3),
        Number(body.cleanliness ?? 3),
        Number(body.food_and_drink ?? 3),
        Number(body.leg_room ?? 3),
        Number(body.baggage_handling ?? 3),
        Number(body.checkin_service ?? 3),
        Number(body.onboard_service ?? 3),
      ];
      const avgRating = Number((ratings.reduce((a, b) => a + b, 0) / 10).toFixed(2));
      const synthetic: PassengerJourney = {
        passenger_id: 'PAX-SIM',
        gender: body.gender === 'Female' ? 'Female' : 'Male',
        age: Math.max(18, Math.min(90, Number(body.age ?? 34))),
        loyalty: body.loyalty === 'disloyal Customer' ? 'disloyal Customer' : 'Loyal Customer',
        travel_purpose:
          body.travel_purpose === 'Personal travel' ? 'Personal travel' : 'Business travel',
        travel_class:
          body.travel_class === 'Business' || body.travel_class === 'Eco Plus'
            ? body.travel_class
            : 'Economy',
        route: String(body.route ?? 'HYD-BLR'),
        origin: 'HYD',
        destination: 'BLR',
        route_type: Number(body.flight_distance ?? 1200) > 2000 ? 'International' : 'Domestic',
        flight_distance: Math.max(200, Math.min(10000, Number(body.flight_distance ?? 1500))),
        departure_delay: Math.max(0, Math.min(360, Number(body.departure_delay ?? 20))),
        arrival_delay: Math.max(0, Math.min(360, Number(body.departure_delay ?? 20) + 4)),
        fare_inr: Number(body.fare_inr ?? 7500),
        booking_channel: 'Direct Web',
        travel_date: '2026-11-15',
        travel_month: '2026-11',
        seat_comfort: ratings[0],
        online_boarding: ratings[1],
        inflight_entertainment: ratings[2],
        inflight_wifi: ratings[3],
        cleanliness: ratings[4],
        food_and_drink: ratings[5],
        leg_room: ratings[6],
        baggage_handling: ratings[7],
        checkin_service: ratings[8],
        onboard_service: ratings[9],
        avg_rating: avgRating,
        satisfaction: 'dissatisfied',
        satisfied_binary: 0,
        segment: 'Simulated',
        hive_partition: 'travel_month=2026-11/travel_class=Economy',
      };
      res.json(runtimeModel.predictSingle(synthetic));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Prediction failed' });
    }
  });

  app.post('/api/pipeline/rebuild', (req, res) => {
    const seed = Number(req.body?.seed) || Math.floor(100000 + Math.random() * 900000);
    const count = Math.max(5000, Math.min(30000, Number(req.body?.count) || 25000));
    const elapsedMs = initializeSystem(count, seed);
    res.json({
      status: 'ok',
      elapsed_ms: elapsedMs,
      count,
      seed,
      best_model: runtimeModel.results.best_model,
    });
  });

  app.get('/api/passengers', (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(10, Math.min(100, Number(req.query.limit) || 20));
    const travel_class = typeof req.query.travel_class === 'string' ? req.query.travel_class : undefined;
    const satisfaction = typeof req.query.satisfaction === 'string' ? req.query.satisfaction : undefined;
    const route = typeof req.query.route === 'string' ? req.query.route : undefined;
    const segment = typeof req.query.segment === 'string' ? req.query.segment : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    res.json(
      mongo.browsePassengers({
        page,
        limit,
        travel_class,
        satisfaction,
        route,
        segment,
        search,
      })
    );
  });

  app.get('/api/mongo/meta', (_req, res) => {
    res.json(mongo.getCollectionsMeta());
  });

  app.post('/api/mongo/aggregate', (req, res) => {
    try {
      const collection =
        req.body?.collection === 'segment_profiles' ? 'segment_profiles' : 'passengers';
      const pipeline = Array.isArray(req.body?.pipeline) ? req.body.pipeline : [];
      if (pipeline.length === 0) {
        res.status(400).json({ error: 'Pipeline array cannot be empty.' });
        return;
      }
      res.json(mongo.runAggregation(collection, pipeline));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to execute MongoDB aggregation pipeline.',
      });
    }
  });

  app.get('/api/hive/meta', (_req, res) => {
    res.json({
      tables: hive.getTablesMeta(),
      partitions: hive.getPartitionsSummary(),
    });
  });

  app.post('/api/hive/query', (req, res) => {
    try {
      const query = String(req.body?.query ?? '');
      if (!query.trim()) {
        res.status(400).json({ error: 'HiveQL query string is required.' });
        return;
      }
      res.json(hive.executeHiveQL(query));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'HiveQL execution error.',
      });
    }
  });

  app.post('/api/hive/sync', (_req, res) => {
    const t0 = performance.now();
    hive.syncFromMongo(passengers, runtimeModel.segmentProfiles);
    res.json({
      status: 'synced',
      rows_synced: passengers.length,
      partitions_updated: 36,
      elapsed_ms: Number((performance.now() - t0).toFixed(2)),
      synced_at: new Date().toISOString(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
