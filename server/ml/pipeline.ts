import type {
  AtRiskPassenger,
  ConfusionMatrix,
  FeatureImportance,
  MLResults,
  ModelMetric,
  PassengerJourney,
  SegmentProfile,
  SilhouettePoint,
} from '../../src/types/analytics.ts';
import {
  CLASS_FEATURE_NAMES,
  FEATURE_LABELS,
  evaluateRuleFlags,
  extractClassificationVector,
  extractClusterVector,
  fitScaler,
  transformRow,
  type ScalerStats,
} from './features.ts';

function sigmoid(z: number): number {
  if (z > 30) return 1;
  if (z < -30) return 0;
  return 1 / (1 + Math.exp(-z));
}

function computeRocAuc(labels: number[], probs: number[]): number {
  const pairs = labels.map((y, idx) => ({ y, p: probs[idx] }));
  pairs.sort((a, b) => b.p - a.p);

  let pos = 0;
  let neg = 0;
  for (const item of pairs) {
    if (item.y === 1) pos++;
    else neg++;
  }
  if (pos === 0 || neg === 0) return 0.5;

  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let auc = 0;

  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;

    if (i === pairs.length - 1 || pairs[i + 1].p !== pairs[i].p) {
      auc += ((fp - prevFp) * (tp + prevTp)) / 2;
      prevTp = tp;
      prevFp = fp;
    }
  }

  return auc / (pos * neg);
}

function evaluateClassification(
  name: string,
  yTrue: number[],
  probs: number[]
): { metric: ModelMetric; cm: ConfusionMatrix } {
  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const pred = probs[i] >= 0.5 ? 1 : 0;
    const actual = yTrue[i];
    if (pred === 1 && actual === 1) tp++;
    else if (pred === 0 && actual === 0) tn++;
    else if (pred === 1 && actual === 0) fp++;
    else fn++;
  }

  const accuracy = (tp + tn) / yTrue.length;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const rocAuc = computeRocAuc(yTrue, probs);

  return {
    metric: {
      model: name,
      accuracy: Number(accuracy.toFixed(3)),
      precision: Number(precision.toFixed(3)),
      recall: Number(recall.toFixed(3)),
      f1_score: Number(f1.toFixed(3)),
      roc_auc: Number(rocAuc.toFixed(3)),
      is_best: false,
    },
    cm: { tn, fp, fn, tp, model: name },
  };
}

// 1. Logistic Regression with L2 regularization
interface TrainedLogistic {
  weights: number[];
  bias: number;
}

function trainLogisticRegression(
  X: number[][],
  y: number[],
  epochs = 110,
  lr = 0.25,
  l2 = 0.001
): TrainedLogistic {
  const n = X.length;
  const d = X[0].length;
  const weights = new Array<number>(d).fill(0);
  let bias = 0;

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = new Array<number>(d).fill(0);
    let gradB = 0;

    for (let i = 0; i < n; i++) {
      const row = X[i];
      let z = bias;
      for (let j = 0; j < d; j++) z += weights[j] * row[j];
      const err = sigmoid(z) - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) {
        gradW[j] += err * row[j];
      }
    }

    const step = lr / n;
    bias -= step * gradB;
    for (let j = 0; j < d; j++) {
      weights[j] -= step * gradW[j] + lr * l2 * weights[j];
    }
  }

  return { weights, bias };
}

function predictLogistic(model: TrainedLogistic, X: number[][]): number[] {
  return X.map((row) => {
    let z = model.bias;
    for (let j = 0; j < row.length; j++) z += model.weights[j] * row[j];
    return sigmoid(z);
  });
}

// 2. Fast CART Decision Tree (binary classification or regression for GBDT)
interface TreeNode {
  feature?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
  value: number;
}

function buildTree(
  X: number[][],
  targets: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  featureSubsetSize: number | null,
  importances: number[],
  isRegression: boolean,
  rngState: { s: number }
): TreeNode {
  const n = indices.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += targets[indices[i]];
  const meanVal = sum / n;

  if (depth >= maxDepth || n < minSamplesSplit) {
    return { value: meanVal };
  }

  if (!isRegression && (meanVal <= 0.005 || meanVal >= 0.995)) {
    return { value: meanVal };
  }

  const d = X[0].length;
  let candidateFeatures: number[];
  if (featureSubsetSize && featureSubsetSize < d) {
    const pool = Array.from({ length: d }, (_, k) => k);
    for (let i = pool.length - 1; i > 0; i--) {
      rngState.s = (rngState.s * 1664525 + 1013904223) >>> 0;
      const j = rngState.s % (i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    candidateFeatures = pool.slice(0, featureSubsetSize);
  } else {
    candidateFeatures = Array.from({ length: d }, (_, k) => k);
  }

  const parentImpurity = isRegression
    ? (() => {
        let sse = 0;
        for (let i = 0; i < n; i++) {
          const diff = targets[indices[i]] - meanVal;
          sse += diff * diff;
        }
        return sse / n;
      })()
    : 2 * meanVal * (1 - meanVal);

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;

  // Evaluate quantile-spaced thresholds for speed
  for (const f of candidateFeatures) {
    const vals = new Array<number>(n);
    for (let i = 0; i < n; i++) vals[i] = X[indices[i]][f];
    vals.sort((a, b) => a - b);

    const numThresholds = Math.min(8, n - 1);
    const seen = new Set<number>();

    for (let t = 1; t <= numThresholds; t++) {
      const idx = Math.floor((t * n) / (numThresholds + 1));
      const thr = vals[idx];
      if (seen.has(thr)) continue;
      seen.add(thr);

      let leftCount = 0;
      let leftSum = 0;
      let leftSq = 0;
      let rightCount = 0;
      let rightSum = 0;
      let rightSq = 0;

      for (let i = 0; i < n; i++) {
        const rowIdx = indices[i];
        const yv = targets[rowIdx];
        if (X[rowIdx][f] <= thr) {
          leftCount++;
          leftSum += yv;
          if (isRegression) leftSq += yv * yv;
        } else {
          rightCount++;
          rightSum += yv;
          if (isRegression) rightSq += yv * yv;
        }
      }

      if (leftCount < 5 || rightCount < 5) continue;

      const leftMean = leftSum / leftCount;
      const rightMean = rightSum / rightCount;

      const leftImp = isRegression
        ? leftSq / leftCount - leftMean * leftMean
        : 2 * leftMean * (1 - leftMean);
      const rightImp = isRegression
        ? rightSq / rightCount - rightMean * rightMean
        : 2 * rightMean * (1 - rightMean);

      const weightedImp = (leftCount * leftImp + rightCount * rightImp) / n;
      const gain = parentImpurity - weightedImp;

      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = thr;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-6) {
    return { value: meanVal };
  }

  importances[bestFeature] += bestGain * n;

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const rowIdx = indices[i];
    if (X[rowIdx][bestFeature] <= bestThreshold) leftIdx.push(rowIdx);
    else rightIdx.push(rowIdx);
  }

  return {
    feature: bestFeature,
    threshold: bestThreshold,
    value: meanVal,
    left: buildTree(
      X,
      targets,
      leftIdx,
      depth + 1,
      maxDepth,
      minSamplesSplit,
      featureSubsetSize,
      importances,
      isRegression,
      rngState
    ),
    right: buildTree(
      X,
      targets,
      rightIdx,
      depth + 1,
      maxDepth,
      minSamplesSplit,
      featureSubsetSize,
      importances,
      isRegression,
      rngState
    ),
  };
}

function predictTreeRow(node: TreeNode, row: number[]): number {
  let cur = node;
  while (cur.feature !== undefined && cur.threshold !== undefined && cur.left && cur.right) {
    cur = row[cur.feature] <= cur.threshold ? cur.left : cur.right;
  }
  return cur.value;
}

// 3. K-Means Clustering + Silhouette Validation
function runKMeans(
  data: number[][],
  k: number,
  iterations = 18,
  seed = 42
): { labels: number[]; centroids: number[][] } {
  const n = data.length;
  const d = data[0].length;
  const centroids: number[][] = [];

  // Deterministic spread initialization (k-means++ light)
  let s = seed;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  centroids.push([...data[Math.floor(nextRand() * n)]]);
  while (centroids.length < k) {
    const sampleStep = Math.max(1, Math.floor(n / 600));
    let bestIdx = 0;
    let bestDist = -1;
    for (let i = 0; i < n; i += sampleStep) {
      let minD = Infinity;
      for (const c of centroids) {
        let dist = 0;
        for (let j = 0; j < d; j++) {
          const diff = data[i][j] - c[j];
          dist += diff * diff;
        }
        if (dist < minD) minD = dist;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = i;
      }
    }
    centroids.push([...data[bestIdx]]);
  }

  const labels = new Array<number>(n).fill(0);

  for (let iter = 0; iter < iterations; iter++) {
    const sums = Array.from({ length: k }, () => new Array<number>(d).fill(0));
    const counts = new Array<number>(k).fill(0);

    for (let i = 0; i < n; i++) {
      const row = data[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        let dist = 0;
        const cent = centroids[c];
        for (let j = 0; j < d; j++) {
          const diff = row[j] - cent[j];
          dist += diff * diff;
        }
        if (dist < bestD) {
          bestD = dist;
          bestC = c;
        }
      }
      labels[i] = bestC;
      counts[bestC]++;
      for (let j = 0; j < d; j++) sums[bestC][j] += row[j];
    }

    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }
  }

  return { labels, centroids };
}

function computeSilhouette(sample: number[][], labels: number[], k: number): number {
  const n = sample.length;
  let total = 0;

  for (let i = 0; i < n; i++) {
    const ownCluster = labels[i];
    const clusterDist = new Array<number>(k).fill(0);
    const clusterCounts = new Array<number>(k).fill(0);

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      let d2 = 0;
      for (let f = 0; f < sample[i].length; f++) {
        const diff = sample[i][f] - sample[j][f];
        d2 += diff * diff;
      }
      const c = labels[j];
      clusterDist[c] += Math.sqrt(d2);
      clusterCounts[c]++;
    }

    const a = clusterCounts[ownCluster] > 0 ? clusterDist[ownCluster] / clusterCounts[ownCluster] : 0;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c !== ownCluster && clusterCounts[c] > 0) {
        const meanD = clusterDist[c] / clusterCounts[c];
        if (meanD < b) b = meanD;
      }
    }
    if (b === Infinity) b = 0;
    const denom = Math.max(a, b);
    total += denom > 0 ? (b - a) / denom : 0;
  }

  return Number((total / n).toFixed(3));
}

export interface TrainedRuntimeModel {
  results: MLResults;
  segmentProfiles: SegmentProfile[];
  atRiskPassengers: AtRiskPassenger[];
  predictSingle: (journey: PassengerJourney) => {
    dissatisfaction_prob: number;
    satisfaction_prob: number;
    predicted_label: 'satisfied' | 'dissatisfied';
    reasons: string[];
  };
}

export function trainAndSegmentPipeline(journeys: PassengerJourney[]): TrainedRuntimeModel {
  const n = journeys.length;

  // Deterministic 80/20 split using stride index so both train and test cover all months/routes
  const trainIdx: number[] = [];
  const testIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i % 5 === 0) testIdx.push(i);
    else trainIdx.push(i);
  }

  const rawAll = journeys.map(extractClassificationVector);
  const trainRaw = trainIdx.map((idx) => rawAll[idx]);
  const testRaw = testIdx.map((idx) => rawAll[idx]);
  const scaler: ScalerStats = fitScaler(trainRaw);

  const XTrain = trainRaw.map((r) => transformRow(r, scaler));
  const XTest = testRaw.map((r) => transformRow(r, scaler));
  const yTrain = trainIdx.map((idx) => journeys[idx].satisfied_binary);
  const yTest = testIdx.map((idx) => journeys[idx].satisfied_binary);

  // 1. Logistic Regression
  const logModel = trainLogisticRegression(XTrain, yTrain, 110, 0.35, 0.0005);
  const logProbs = predictLogistic(logModel, XTest);
  const logEval = evaluateClassification('Logistic Regression', yTest, logProbs);

  // 2. Single Decision Tree
  const dtImportances = new Array<number>(CLASS_FEATURE_NAMES.length).fill(0);
  const dtIndices = Array.from({ length: Math.min(8000, XTrain.length) }, (_, i) => i);
  const dtModel = buildTree(
    XTrain,
    yTrain,
    dtIndices,
    0,
    6,
    30,
    null,
    dtImportances,
    false,
    { s: 101 }
  );
  const dtProbs = XTest.map((row) => predictTreeRow(dtModel, row));
  const dtEval = evaluateClassification('Decision Tree', yTest, dtProbs);

  // 3. Random Forest (14 trees)
  const rfImportances = new Array<number>(CLASS_FEATURE_NAMES.length).fill(0);
  const rfTrees: TreeNode[] = [];
  const rngState = { s: 777 };
  for (let t = 0; t < 14; t++) {
    const subIdx: number[] = [];
    for (let s = 0; s < 4500; s++) {
      rngState.s = (rngState.s * 1664525 + 1013904223) >>> 0;
      subIdx.push(rngState.s % XTrain.length);
    }
    rfTrees.push(
      buildTree(XTrain, yTrain, subIdx, 0, 7, 20, 5, rfImportances, false, rngState)
    );
  }
  const rfProbs = XTest.map((row) => {
    let sum = 0;
    for (const tree of rfTrees) sum += predictTreeRow(tree, row);
    return sum / rfTrees.length;
  });
  const rfEval = evaluateClassification('Random Forest', yTest, rfProbs);

  // 4. Gradient Boosting (18 shallow trees on log-odds residuals)
  const gbImportances = new Array<number>(CLASS_FEATURE_NAMES.length).fill(0);
  const basePos = yTrain.reduce<number>((acc, v) => acc + v, 0) / yTrain.length;
  const baseF0 = Math.log(basePos / (1 - basePos));
  const trainF = new Array<number>(XTrain.length).fill(baseF0);
  const gbTrees: TreeNode[] = [];
  const learningRate = 0.22;

  for (let m = 0; m < 18; m++) {
    const residuals = new Array<number>(XTrain.length);
    for (let i = 0; i < XTrain.length; i++) {
      residuals[i] = yTrain[i] - sigmoid(trainF[i]);
    }
    const subIdx: number[] = [];
    for (let s = 0; s < 4500; s++) {
      rngState.s = (rngState.s * 1664525 + 1013904223) >>> 0;
      subIdx.push(rngState.s % XTrain.length);
    }
    const tree = buildTree(XTrain, residuals, subIdx, 0, 3, 25, 8, gbImportances, true, rngState);
    gbTrees.push(tree);
    for (let i = 0; i < XTrain.length; i++) {
      trainF[i] += learningRate * 2.2 * predictTreeRow(tree, XTrain[i]);
    }
  }
  const gbProbs = XTest.map((row) => {
    let f = baseF0;
    for (const tree of gbTrees) f += learningRate * 2.2 * predictTreeRow(tree, row);
    return sigmoid(f);
  });
  const gbEval = evaluateClassification('Gradient Boosting', yTest, gbProbs);

  const evals = [logEval, dtEval, rfEval, gbEval];
  let bestIdx = 0;
  for (let i = 1; i < evals.length; i++) {
    if (evals[i].metric.roc_auc > evals[bestIdx].metric.roc_auc) {
      bestIdx = i;
    }
  }
  evals[bestIdx].metric.is_best = true;
  const bestModelName = evals[bestIdx].metric.model;

  // Normalize Random Forest feature importances
  const rfImpSum = rfImportances.reduce((a, b) => a + b, 0) || 1;
  const featureImportances: FeatureImportance[] = CLASS_FEATURE_NAMES.map((name, idx) => ({
    feature: name,
    label: FEATURE_LABELS[name] || name,
    importance: Number((rfImportances[idx] / rfImpSum).toFixed(3)),
  }))
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 10);

  // K-Means Segmentation on 7 behavioural features
  const clusterRaw = journeys.map(extractClusterVector);
  const clusterScaler = fitScaler(clusterRaw);
  const XCluster = clusterRaw.map((r) => transformRow(r, clusterScaler));

  // Silhouette scores on 750 stratified sample for k = 2..6
  const sampleStep = Math.floor(n / 750);
  const silSample: number[][] = [];
  for (let i = 0; i < n && silSample.length < 750; i += sampleStep) {
    silSample.push(XCluster[i]);
  }
  const silhouetteScores: SilhouettePoint[] = [];
  for (let k = 2; k <= 6; k++) {
    const res = runKMeans(silSample, k, 14, 100 + k);
    silhouetteScores.push({
      k,
      score: computeSilhouette(silSample, res.labels, k),
      selected: k === 4,
    });
  }

  // Fit K=4 on all 25,000 journeys
  const km4 = runKMeans(XCluster, 4, 18, 2026);

  // Interpret clusters semantically by average fare, business share, distance, class
  const clusterStats = Array.from({ length: 4 }, (_, cid) => ({
    cid,
    count: 0,
    fareSum: 0,
    distSum: 0,
    bizCount: 0,
    bizClassCount: 0,
    ratingSum: 0,
    ageSum: 0,
    delaySum: 0,
    satCount: 0,
  }));

  for (let i = 0; i < n; i++) {
    const c = km4.labels[i];
    const p = journeys[i];
    const st = clusterStats[c];
    st.count++;
    st.fareSum += p.fare_inr;
    st.distSum += p.flight_distance;
    if (p.travel_purpose === 'Business travel') st.bizCount++;
    if (p.travel_class === 'Business') st.bizClassCount++;
    st.ratingSum += p.avg_rating;
    st.ageSum += p.age;
    st.delaySum += p.departure_delay;
    if (p.satisfied_binary === 1) st.satCount++;
  }

  // Assign deterministic interpretable segment names based on centroid characteristics
  const remaining = new Set(clusterStats.map((c) => c.cid));
  const clusterNameMap = new Map<number, string>();

  // Highest avg fare -> Long-Haul Premium Travellers
  let longHaulCid = [...remaining].sort(
    (a, b) => clusterStats[b].fareSum / clusterStats[b].count - clusterStats[a].fareSum / clusterStats[a].count
  )[0];
  clusterNameMap.set(longHaulCid, 'Long-Haul Premium Travellers');
  remaining.delete(longHaulCid);

  // Highest Business class share among remaining -> Business-Class Frequent Flyers
  let bizFlyerCid = [...remaining].sort(
    (a, b) =>
      clusterStats[b].bizClassCount / clusterStats[b].count -
      clusterStats[a].bizClassCount / clusterStats[a].count
  )[0];
  clusterNameMap.set(bizFlyerCid, 'Business-Class Frequent Flyers');
  remaining.delete(bizFlyerCid);

  // Highest Business travel share among remaining 2 -> Economy Business Commuters
  let commuterCid = [...remaining].sort(
    (a, b) =>
      clusterStats[b].bizCount / clusterStats[b].count -
      clusterStats[a].bizCount / clusterStats[a].count
  )[0];
  clusterNameMap.set(commuterCid, 'Economy Business Commuters');
  remaining.delete(commuterCid);

  // Final cluster -> Budget Leisure Travellers
  const budgetCid = [...remaining][0];
  clusterNameMap.set(budgetCid, 'Budget Leisure Travellers');

  // Write segment back onto every passenger document
  for (let i = 0; i < n; i++) {
    journeys[i].segment = clusterNameMap.get(km4.labels[i]) || 'Budget Leisure Travellers';
  }

  const segmentProfiles: SegmentProfile[] = clusterStats
    .map((st) => ({
      segment: clusterNameMap.get(st.cid) || 'Unknown',
      size: st.count,
      share_pct: Number(((st.count / n) * 100).toFixed(1)),
      avg_age: Number((st.ageSum / st.count).toFixed(1)),
      avg_distance: Math.round(st.distSum / st.count),
      avg_fare: Math.round(st.fareSum / st.count),
      avg_rating: Number((st.ratingSum / st.count).toFixed(2)),
      avg_delay: Number((st.delaySum / st.count).toFixed(1)),
      business_travel_pct: Number(((st.bizCount / st.count) * 100).toFixed(1)),
      satisfaction_rate: Number(((st.satCount / st.count) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.avg_fare - a.avg_fare);

  const predictSatisfiedProb = (rowScaled: number[]): number => {
    if (bestModelName === 'Gradient Boosting') {
      let f = baseF0;
      for (const tree of gbTrees) f += learningRate * 2.2 * predictTreeRow(tree, rowScaled);
      return sigmoid(f);
    }
    if (bestModelName === 'Random Forest') {
      let sum = 0;
      for (const tree of rfTrees) sum += predictTreeRow(tree, rowScaled);
      return sum / rfTrees.length;
    }
    if (bestModelName === 'Decision Tree') {
      return predictTreeRow(dtModel, rowScaled);
    }
    let z = logModel.bias;
    for (let j = 0; j < rowScaled.length; j++) z += logModel.weights[j] * rowScaled[j];
    return sigmoid(z);
  };

  // Score the 1,500 most recent journeys for At-Risk Triage
  const recentSorted = [...journeys]
    .sort((a, b) => b.travel_date.localeCompare(a.travel_date))
    .slice(0, 1500);

  const atRiskPassengers: AtRiskPassenger[] = recentSorted
    .map((p) => {
      const scaled = transformRow(extractClassificationVector(p), scaler);
      const satProb = predictSatisfiedProb(scaled);
      const disProb = Number((1 - satProb).toFixed(3));
      return {
        passenger_id: p.passenger_id,
        travel_date: p.travel_date,
        route: p.route,
        travel_class: p.travel_class,
        travel_purpose: p.travel_purpose,
        loyalty: p.loyalty,
        age: p.age,
        fare_inr: p.fare_inr,
        departure_delay: p.departure_delay,
        avg_rating: p.avg_rating,
        online_boarding: p.online_boarding,
        inflight_entertainment: p.inflight_entertainment,
        inflight_wifi: p.inflight_wifi,
        seat_comfort: p.seat_comfort,
        segment: p.segment,
        dissatisfaction_prob: disProb,
        actual_satisfaction: p.satisfaction,
        reasons: evaluateRuleFlags(p),
      };
    })
    .sort((a, b) => b.dissatisfaction_prob - a.dissatisfaction_prob)
    .slice(0, 50);

  return {
    results: {
      trained_at: new Date().toISOString(),
      train_size: trainIdx.length,
      test_size: testIdx.length,
      best_model: bestModelName,
      models: evals.map((e) => e.metric),
      confusion_matrix: evals[bestIdx].cm,
      feature_importances: featureImportances,
      silhouette_scores: silhouetteScores,
    },
    segmentProfiles,
    atRiskPassengers,
    predictSingle: (journey: PassengerJourney) => {
      const scaled = transformRow(extractClassificationVector(journey), scaler);
      const satProb = predictSatisfiedProb(scaled);
      const disProb = 1 - satProb;
      return {
        dissatisfaction_prob: Number(disProb.toFixed(3)),
        satisfaction_prob: Number(satProb.toFixed(3)),
        predicted_label: satProb >= 0.5 ? 'satisfied' : 'dissatisfied',
        reasons: evaluateRuleFlags(journey),
      };
    },
  };
}
