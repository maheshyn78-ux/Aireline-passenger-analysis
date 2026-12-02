import type { PassengerJourney } from '../../src/types/analytics.ts';

export const CLASS_FEATURE_NAMES = [
  'age',
  'flight_distance',
  'departure_delay',
  'arrival_delay',
  'gender_male',
  'loyalty_loyal',
  'purpose_business',
  'class_ordinal',
  'seat_comfort',
  'online_boarding',
  'inflight_entertainment',
  'inflight_wifi',
  'cleanliness',
  'food_and_drink',
  'leg_room',
  'baggage_handling',
  'checkin_service',
  'onboard_service',
] as const;

export const FEATURE_LABELS: Record<string, string> = {
  age: 'Passenger Age',
  flight_distance: 'Flight Distance (km)',
  departure_delay: 'Departure Delay (min)',
  arrival_delay: 'Arrival Delay (min)',
  gender_male: 'Gender (Male)',
  loyalty_loyal: 'Customer Loyalty',
  purpose_business: 'Business Travel Purpose',
  class_ordinal: 'Travel Class (Ordinal)',
  seat_comfort: 'Seat Comfort Rating',
  online_boarding: 'Online Boarding Rating',
  inflight_entertainment: 'In-Flight Entertainment',
  inflight_wifi: 'In-Flight Wi-Fi Service',
  cleanliness: 'Cabin Cleanliness',
  food_and_drink: 'Food & Drink Quality',
  leg_room: 'Leg Room Service',
  baggage_handling: 'Baggage Handling',
  checkin_service: 'Check-In Service',
  onboard_service: 'On-Board Service',
};

export function extractClassificationVector(p: PassengerJourney): number[] {
  const classOrd = p.travel_class === 'Business' ? 2 : p.travel_class === 'Eco Plus' ? 1 : 0;
  return [
    p.age,
    p.flight_distance,
    p.departure_delay,
    p.arrival_delay,
    p.gender === 'Male' ? 1 : 0,
    p.loyalty === 'Loyal Customer' ? 1 : 0,
    p.travel_purpose === 'Business travel' ? 1 : 0,
    classOrd,
    p.seat_comfort,
    p.online_boarding,
    p.inflight_entertainment,
    p.inflight_wifi,
    p.cleanliness,
    p.food_and_drink,
    p.leg_room,
    p.baggage_handling,
    p.checkin_service,
    p.onboard_service,
  ];
}

export function extractClusterVector(p: PassengerJourney): number[] {
  const classOrd = p.travel_class === 'Business' ? 2 : p.travel_class === 'Eco Plus' ? 1 : 0;
  return [
    p.age,
    p.flight_distance,
    p.fare_inr,
    p.departure_delay,
    p.avg_rating,
    classOrd,
    p.travel_purpose === 'Business travel' ? 1 : 0,
  ];
}

export interface ScalerStats {
  means: number[];
  stds: number[];
}

export function fitScaler(matrix: number[][]): ScalerStats {
  const n = matrix.length;
  const dims = matrix[0].length;
  const means = new Array<number>(dims).fill(0);
  const stds = new Array<number>(dims).fill(0);

  for (let i = 0; i < n; i++) {
    const row = matrix[i];
    for (let j = 0; j < dims; j++) {
      means[j] += row[j];
    }
  }
  for (let j = 0; j < dims; j++) {
    means[j] /= n;
  }

  for (let i = 0; i < n; i++) {
    const row = matrix[i];
    for (let j = 0; j < dims; j++) {
      const diff = row[j] - means[j];
      stds[j] += diff * diff;
    }
  }
  for (let j = 0; j < dims; j++) {
    stds[j] = Math.sqrt(stds[j] / n) || 1;
  }

  return { means, stds };
}

export function transformRow(row: number[], scaler: ScalerStats): number[] {
  return row.map((v, idx) => (v - scaler.means[idx]) / scaler.stds[idx]);
}

export function evaluateRuleFlags(p: PassengerJourney): string[] {
  const reasons: string[] = [];
  if (p.online_boarding <= 2) {
    reasons.push(`Poor online boarding (${p.online_boarding}/5)`);
  }
  if (p.departure_delay >= 45) {
    reasons.push(`Long departure delay (${p.departure_delay}m)`);
  }
  if (p.inflight_entertainment <= 2) {
    reasons.push(`Low entertainment (${p.inflight_entertainment}/5)`);
  }
  if (p.seat_comfort <= 2) {
    reasons.push(`Low seat comfort (${p.seat_comfort}/5)`);
  }
  if (p.inflight_wifi <= 2) {
    reasons.push(`Weak Wi-Fi (${p.inflight_wifi}/5)`);
  }
  if (p.travel_class === 'Economy' && p.flight_distance >= 1800) {
    reasons.push(`Long-haul in Economy (${p.flight_distance} km)`);
  }
  if (p.loyalty === 'disloyal Customer' && p.travel_purpose === 'Personal travel') {
    reasons.push('Non-loyal leisure traveller');
  }
  if (p.leg_room <= 2) {
    reasons.push(`Tight leg room (${p.leg_room}/5)`);
  }
  if (reasons.length === 0 && p.avg_rating < 3.0) {
    reasons.push(`Below-average service (${p.avg_rating}/5)`);
  }
  return reasons.slice(0, 4);
}
