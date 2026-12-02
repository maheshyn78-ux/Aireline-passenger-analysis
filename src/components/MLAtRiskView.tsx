import React, { useState } from 'react';
import type { AtRiskPassenger, MLResults, TravelClass } from '../types/analytics';
import { HorizontalBarList } from './Charts';

interface SimResult {
  dissatisfaction_prob: number;
  satisfaction_prob: number;
  predicted_label: 'satisfied' | 'dissatisfied';
  reasons: string[];
}

export function MLAtRiskView({
  ml,
  atRisk,
}: {
  ml: MLResults;
  atRisk: AtRiskPassenger[];
}) {
  const [simClass, setSimClass] = useState<TravelClass>('Economy');
  const [simPurpose, setSimPurpose] = useState<'Business travel' | 'Personal travel'>('Personal travel');
  const [simLoyalty, setSimLoyalty] = useState<'Loyal Customer' | 'disloyal Customer'>('disloyal Customer');
  const [simDelay, setSimDelay] = useState(55);
  const [simDist, setSimDist] = useState(2100);
  const [simBoarding, setSimBoarding] = useState(2);
  const [simEntertainment, setSimEntertainment] = useState(2);
  const [simSeat, setSimSeat] = useState(2);
  const [simWifi, setSimWifi] = useState(2);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const runSimulation = async () => {
    setSimLoading(true);
    try {
      const res = await fetch('/api/ml/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          travel_class: simClass,
          travel_purpose: simPurpose,
          loyalty: simLoyalty,
          departure_delay: simDelay,
          flight_distance: simDist,
          online_boarding: simBoarding,
          inflight_entertainment: simEntertainment,
          seat_comfort: simSeat,
          inflight_wifi: simWifi,
          cleanliness: 3,
          food_and_drink: 3,
          leg_room: simSeat,
          baggage_handling: 3,
          checkin_service: 3,
          onboard_service: 3,
        }),
      });
      if (res.ok) {
        setSimResult(await res.json());
      }
    } finally {
      setSimLoading(false);
    }
  };

  const cm = ml.confusion_matrix;
  const maxImp = Math.max(...ml.feature_importances.map((f) => f.importance), 0.25);

  return (
    <div className="space-y-6">
      {/* Row 1: 4-Model Comparison + Confusion Matrix + Feature Importance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Supervised Classifier Comparison
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Trained on {ml.train_size.toLocaleString()} journeys · Evaluated on {ml.test_size.toLocaleString()} held-out test records
                </p>
              </div>
              <span className="text-xs text-sky-400 font-medium shrink-0">
                Active: {ml.best_model}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Model</th>
                    <th className="py-2.5 px-2 font-medium text-right">Accuracy</th>
                    <th className="py-2.5 px-2 font-medium text-right">Precision</th>
                    <th className="py-2.5 px-2 font-medium text-right">Recall</th>
                    <th className="py-2.5 px-2 font-medium text-right">F1-Score</th>
                    <th className="py-2.5 pl-2 font-medium text-right">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ml.models.map((m) => (
                    <tr
                      key={m.model}
                      className={m.is_best ? 'bg-sky-500/5' : 'hover:bg-slate-800/30'}
                    >
                      <td className="py-2.5 pr-3 font-medium text-slate-100">
                        {m.model}
                        {m.is_best && (
                          <span className="ml-2 text-sky-400 font-normal">· Deployed</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-200">
                        {m.accuracy.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-200">
                        {m.precision.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-200">
                        {m.recall.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-200">
                        {m.f1_score.toFixed(3)}
                      </td>
                      <td
                        className={`py-2.5 pl-2 text-right font-mono-tabular font-semibold ${
                          m.is_best ? 'text-sky-400' : 'text-slate-200'
                        }`}
                      >
                        {m.roc_auc.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Confusion Matrix */}
          <div className="border-t border-slate-800 pt-4">
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Test Set Confusion Matrix ({cm.model})
              </h3>
              <span className="text-xs text-slate-500 font-mono-tabular">
                n = {(cm.tn + cm.fp + cm.fn + cm.tp).toLocaleString()}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div />
              <div className="text-center text-slate-400 py-1">Pred. Dissatisfied</div>
              <div className="text-center text-slate-400 py-1">Pred. Satisfied</div>

              <div className="flex items-center text-slate-400">Actual Dissatisfied</div>
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded p-2.5 text-center">
                <div className="font-mono-tabular text-base font-semibold text-emerald-400">
                  {cm.tn.toLocaleString()}
                </div>
                <div className="text-slate-400 mt-0.5">True Negative</div>
              </div>
              <div className="bg-rose-500/10 border border-rose-500/20 rounded p-2.5 text-center">
                <div className="font-mono-tabular text-base font-semibold text-rose-400">
                  {cm.fp.toLocaleString()}
                </div>
                <div className="text-slate-400 mt-0.5">False Positive</div>
              </div>

              <div className="flex items-center text-slate-400">Actual Satisfied</div>
              <div className="bg-amber-500/10 border border-amber-500/20 rounded p-2.5 text-center">
                <div className="font-mono-tabular text-base font-semibold text-amber-400">
                  {cm.fn.toLocaleString()}
                </div>
                <div className="text-slate-400 mt-0.5">False Negative</div>
              </div>
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded p-2.5 text-center">
                <div className="font-mono-tabular text-base font-semibold text-emerald-400">
                  {cm.tp.toLocaleString()}
                </div>
                <div className="text-slate-400 mt-0.5">True Positive</div>
              </div>
            </div>
          </div>
        </div>

        {/* Feature Importance */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-lg p-5">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Random Forest Feature Importance
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Top 10 satisfaction drivers ranked by mean Gini impurity decrease
              </p>
            </div>
          </div>
          <HorizontalBarList
            unit=""
            maxScale={maxImp}
            items={ml.feature_importances.map((f) => ({
              label: f.label,
              value: f.importance,
              tone: 'sky',
            }))}
          />
        </div>
      </div>

      {/* Row 2: Interactive What-If Risk Simulator */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Live Journey Risk Simulator & Explainable Rules
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Score a hypothetical passenger journey with the deployed {ml.best_model} model and rule checks
            </p>
          </div>
          <button
            onClick={runSimulation}
            disabled={simLoading}
            className="px-4 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {simLoading ? 'Scoring...' : 'Predict Risk Score'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
          <label className="space-y-1.5">
            <span className="text-slate-400 block">Travel Class</span>
            <select
              value={simClass}
              onChange={(e) => setSimClass(e.target.value as TravelClass)}
              className="w-full bg-[#090D16] border border-slate-700 rounded px-2.5 py-2 text-slate-100"
            >
              <option value="Economy">Economy</option>
              <option value="Eco Plus">Eco Plus</option>
              <option value="Business">Business</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Travel Purpose</span>
            <select
              value={simPurpose}
              onChange={(e) =>
                setSimPurpose(e.target.value as 'Business travel' | 'Personal travel')
              }
              className="w-full bg-[#090D16] border border-slate-700 rounded px-2.5 py-2 text-slate-100"
            >
              <option value="Personal travel">Personal travel</option>
              <option value="Business travel">Business travel</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Loyalty</span>
            <select
              value={simLoyalty}
              onChange={(e) =>
                setSimLoyalty(e.target.value as 'Loyal Customer' | 'disloyal Customer')
              }
              className="w-full bg-[#090D16] border border-slate-700 rounded px-2.5 py-2 text-slate-100"
            >
              <option value="disloyal Customer">Disloyal Customer</option>
              <option value="Loyal Customer">Loyal Customer</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Departure Delay (min)</span>
            <input
              type="number"
              min={0}
              max={240}
              value={simDelay}
              onChange={(e) => setSimDelay(Number(e.target.value))}
              className="w-full bg-[#090D16] border border-slate-700 rounded px-2.5 py-2 text-slate-100 font-mono-tabular"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Distance (km)</span>
            <input
              type="number"
              min={300}
              max={7000}
              value={simDist}
              onChange={(e) => setSimDist(Number(e.target.value))}
              className="w-full bg-[#090D16] border border-slate-700 rounded px-2.5 py-2 text-slate-100 font-mono-tabular"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Online Boarding (1–5)</span>
            <input
              type="range"
              min={1}
              max={5}
              value={simBoarding}
              onChange={(e) => setSimBoarding(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
            <span className="font-mono-tabular text-slate-300">{simBoarding} / 5</span>
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Entertainment (1–5)</span>
            <input
              type="range"
              min={1}
              max={5}
              value={simEntertainment}
              onChange={(e) => setSimEntertainment(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
            <span className="font-mono-tabular text-slate-300">{simEntertainment} / 5</span>
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">Seat Comfort (1–5)</span>
            <input
              type="range"
              min={1}
              max={5}
              value={simSeat}
              onChange={(e) => setSimSeat(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
            <span className="font-mono-tabular text-slate-300">{simSeat} / 5</span>
          </label>

          <label className="space-y-1.5">
            <span className="text-slate-400 block">In-Flight Wi-Fi (1–5)</span>
            <input
              type="range"
              min={1}
              max={5}
              value={simWifi}
              onChange={(e) => setSimWifi(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
            <span className="font-mono-tabular text-slate-300">{simWifi} / 5</span>
          </label>
        </div>

        {simResult && (
          <div className="mt-5 border-t border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-6">
              <div>
                <span className="text-slate-400 block">Predicted Outcome</span>
                <span
                  className={`text-sm font-semibold ${
                    simResult.predicted_label === 'dissatisfied'
                      ? 'text-rose-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {simResult.predicted_label === 'dissatisfied' ? 'At-Risk (Dissatisfied)' : 'Satisfied'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Dissatisfaction Probability</span>
                <span className="text-sm font-semibold font-mono-tabular text-slate-100">
                  {(simResult.dissatisfaction_prob * 100).toFixed(1)}%
                </span>
              </div>
            </div>
            <div className="text-slate-300">
              <span className="text-slate-400 mr-2">Triggered Rules:</span>
              {simResult.reasons.length > 0
                ? simResult.reasons.join(' · ')
                : 'No adverse service rules triggered'}
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Live At-Risk Passengers Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Live Scored At-Risk Passengers
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Highest predicted dissatisfaction probabilities from the 1,500 most recent journeys with rule-based reasons
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono-tabular">
            Top {atRisk.length} prioritized
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Passenger</th>
                <th className="py-2.5 px-3 font-medium">Route & Date</th>
                <th className="py-2.5 px-3 font-medium">Class & Segment</th>
                <th className="py-2.5 px-3 font-medium text-right">Delay</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Rating</th>
                <th className="py-2.5 px-3 font-medium text-right">Risk Score</th>
                <th className="py-2.5 pl-3 font-medium">Rule-Based Reasons</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {atRisk.map((p) => (
                <tr key={p.passenger_id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3 font-mono-tabular font-medium text-slate-100 whitespace-nowrap">
                    {p.passenger_id}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="font-mono-tabular text-slate-200">{p.route}</span>
                    <span className="text-slate-500 ml-2 font-mono-tabular">{p.travel_date}</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="text-slate-200">{p.travel_class}</span>
                    <span className="text-slate-500 block">{p.segment}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-amber-400 whitespace-nowrap">
                    {p.departure_delay} min
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-200">
                    {p.avg_rating.toFixed(2)} / 5
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-rose-400">
                    {(p.dissatisfaction_prob * 100).toFixed(1)}%
                  </td>
                  <td className="py-2.5 pl-3 text-slate-300">
                    {p.reasons.length > 0 ? p.reasons.join(' · ') : 'Composite low score'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
