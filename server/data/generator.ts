import type {
  BookingChannel,
  LoyaltyStatus,
  PassengerJourney,
  TravelClass,
  TravelPurpose,
} from '../../src/types/analytics.ts';

interface RouteSpec {
  code: string;
  origin: string;
  destination: string;
  type: 'Domestic' | 'International';
  distance: number;
  baseFare: number;
  delayBias: number;
  satisfactionBias: number;
}

const ROUTES: RouteSpec[] = [
  { code: 'DEL-BOM', origin: 'DEL', destination: 'BOM', type: 'Domestic', distance: 1148, baseFare: 6800, delayBias: 2, satisfactionBias: 0.08 },
  { code: 'BLR-DEL', origin: 'BLR', destination: 'DEL', type: 'Domestic', distance: 1740, baseFare: 8200, delayBias: 1, satisfactionBias: 0.06 },
  { code: 'HYD-BLR', origin: 'HYD', destination: 'BLR', type: 'Domestic', distance: 500, baseFare: 4400, delayBias: 5, satisfactionBias: -0.28 },
  { code: 'CCU-DEL', origin: 'CCU', destination: 'DEL', type: 'Domestic', distance: 1305, baseFare: 7100, delayBias: 3, satisfactionBias: -0.05 },
  { code: 'PNQ-BLR', origin: 'PNQ', destination: 'BLR', type: 'Domestic', distance: 735, baseFare: 5300, delayBias: 2, satisfactionBias: 0.02 },
  { code: 'GOI-BOM', origin: 'GOI', destination: 'BOM', type: 'Domestic', distance: 435, baseFare: 4100, delayBias: 4, satisfactionBias: -0.10 },
  { code: 'AMD-DEL', origin: 'AMD', destination: 'DEL', type: 'Domestic', distance: 775, baseFare: 5200, delayBias: 1, satisfactionBias: 0.04 },
  { code: 'MAA-SIN', origin: 'MAA', destination: 'SIN', type: 'International', distance: 2920, baseFare: 22500, delayBias: -1, satisfactionBias: 0.14 },
  { code: 'BOM-DXB', origin: 'BOM', destination: 'DXB', type: 'International', distance: 1930, baseFare: 18900, delayBias: 0, satisfactionBias: 0.10 },
  { code: 'COK-DXB', origin: 'COK', destination: 'DXB', type: 'International', distance: 2780, baseFare: 21400, delayBias: 2, satisfactionBias: -0.04 },
  { code: 'HYD-SIN', origin: 'HYD', destination: 'SIN', type: 'International', distance: 3300, baseFare: 24800, delayBias: 0, satisfactionBias: 0.06 },
  { code: 'DEL-LHR', origin: 'DEL', destination: 'LHR', type: 'International', distance: 6720, baseFare: 52000, delayBias: 3, satisfactionBias: 0.12 },
];

const MONTHS = [
  '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05',
  '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
];

// Deterministic Mulberry32 PRNG
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalSample(rng: () => number, mean: number, std: number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z * std;
}

export function generatePassengerDataset(count = 25000, seed = 202607): PassengerJourney[] {
  const rng = createRng(seed);
  const journeys: PassengerJourney[] = new Array(count);

  for (let i = 0; i < count; i++) {
    const routeSpec = ROUTES[Math.floor(rng() * ROUTES.length)];
    const monthIdx = Math.floor(rng() * MONTHS.length);
    const travelMonth = MONTHS[monthIdx];
    const day = 1 + Math.floor(rng() * 28);
    const travelDate = `${travelMonth}-${String(day).padStart(2, '0')}`;

    // Class distribution: ~30.1% Business, ~18.0% Eco Plus, ~51.9% Economy
    const classRoll = rng();
    const travelClass: TravelClass =
      classRoll < 0.301 ? 'Business' : classRoll < 0.481 ? 'Eco Plus' : 'Economy';

    // Travel purpose correlated with class
    const purposeProb =
      travelClass === 'Business' ? 0.86 : travelClass === 'Eco Plus' ? 0.56 : 0.31;
    const travelPurpose: TravelPurpose =
      rng() < purposeProb ? 'Business travel' : 'Personal travel';

    // Loyalty correlated with travel purpose and class
    const loyaltyProb =
      travelClass === 'Business' ? 0.88 : travelPurpose === 'Business travel' ? 0.78 : 0.56;
    const loyalty: LoyaltyStatus =
      rng() < loyaltyProb ? 'Loyal Customer' : 'disloyal Customer';

    // Booking channel
    const chRoll = rng();
    let bookingChannel: BookingChannel;
    if (travelPurpose === 'Business travel' && chRoll < 0.36) {
      bookingChannel = 'Corporate Desk';
    } else if (chRoll < 0.52) {
      bookingChannel = 'Direct Web';
    } else if (chRoll < 0.74) {
      bookingChannel = 'Mobile App';
    } else if (chRoll < 0.88) {
      bookingChannel = 'Travel Agent';
    } else {
      bookingChannel = 'OTA';
    }

    const gender: 'Male' | 'Female' = rng() < 0.51 ? 'Male' : 'Female';
    const ageBase = travelPurpose === 'Business travel' ? normalSample(rng, 41.5, 11.0) : normalSample(rng, 37.2, 14.5);
    const age = Math.round(clamp(ageBase, 18, 78));

    // Distance with slight jitter
    const distance = Math.round(clamp(routeSpec.distance + normalSample(rng, 0, routeSpec.distance * 0.03), 380, 7000));

    // Departure delay: ~56% on-time (0 min), rest exponential tail
    let depDelay = 0;
    if (rng() > 0.555) {
      const exp = -Math.log(Math.max(1e-5, rng())) * (31 + routeSpec.delayBias);
      depDelay = Math.round(clamp(exp, 1, 240));
    }
    const arrDelay = depDelay === 0
      ? (rng() < 0.14 ? Math.round(rng() * 12) : 0)
      : Math.round(clamp(depDelay + normalSample(rng, 1.5, 6), 0, 260));

    // Fare calculation in INR matching ₹34.68 Cr total (~₹13,872 avg)
    const classMult = travelClass === 'Business' ? 2.45 : travelClass === 'Eco Plus' ? 1.32 : 0.76;
    const fareNoise = 0.88 + rng() * 0.28;
    const fareInr = Math.round(routeSpec.baseFare * classMult * fareNoise);

    // 10 SERVQUAL service ratings (1 to 5), shaped by class, loyalty & noise
    const classRatingOffset =
      travelClass === 'Business' ? 0.82 : travelClass === 'Eco Plus' ? 0.22 : -0.28;
    const loyaltyOffset = loyalty === 'Loyal Customer' ? 0.14 : -0.15;
    const commonExperience = normalSample(rng, 3.32 + classRatingOffset + loyaltyOffset, 0.72);

    const rate = (offset = 0) =>
      Math.round(clamp(commonExperience + offset + normalSample(rng, 0, 0.78), 1, 5));

    const online_boarding = rate(travelClass === 'Business' ? 0.28 : -0.05);
    const inflight_entertainment = rate(routeSpec.type === 'International' ? 0.22 : -0.08);
    const seat_comfort = rate(travelClass === 'Business' ? 0.35 : -0.10);
    const inflight_wifi = rate(-0.22);
    const cleanliness = rate(0.08);
    const food_and_drink = rate(0.02);
    const leg_room = rate(travelClass === 'Business' ? 0.32 : -0.12);
    const baggage_handling = rate(0.15);
    const checkin_service = rate(bookingChannel === 'Corporate Desk' ? 0.2 : 0.0);
    const onboard_service = rate(0.12);

    const avgRating = Number(
      (
        (seat_comfort +
          online_boarding +
          inflight_entertainment +
          inflight_wifi +
          cleanliness +
          food_and_drink +
          leg_room +
          baggage_handling +
          checkin_service +
          onboard_service) /
        10
      ).toFixed(2)
    );

    // Satisfaction logit matching report drivers & realistic noise
    const classLogit = travelClass === 'Business' ? 2.65 : travelClass === 'Eco Plus' ? 0.72 : -1.25;
    const purposeLogit = travelPurpose === 'Business travel' ? 1.15 : -0.45;
    const loyaltyLogit = loyalty === 'Loyal Customer' ? 0.75 : -0.40;
    const channelLogit = bookingChannel === 'Corporate Desk' ? 0.45 : 0;
    const ratingLogit =
      (online_boarding - 3.2) * 0.78 +
      (inflight_entertainment - 3.2) * 0.56 +
      (seat_comfort - 3.2) * 0.45 +
      (inflight_wifi - 3.0) * 0.28 +
      (leg_room - 3.2) * 0.24 +
      (cleanliness - 3.2) * 0.20 +
      (onboard_service - 3.2) * 0.18 +
      (baggage_handling - 3.2) * 0.14;
    const delayLogit = depDelay === 0 ? 0.22 : -(depDelay / 52);
    const ageLogit = (age - 39) * 0.009;
    const longHaulEcoPenalty = travelClass === 'Economy' && distance > 1800 ? -0.45 : 0;
    const noise = normalSample(rng, 0, 0.85);

    const logit =
      -0.32 +
      classLogit +
      purposeLogit +
      loyaltyLogit +
      channelLogit +
      ratingLogit +
      delayLogit +
      ageLogit +
      longHaulEcoPenalty +
      routeSpec.satisfactionBias +
      noise;

    const prob = 1 / (1 + Math.exp(-logit));
    const satisfiedBinary: 0 | 1 = rng() < prob ? 1 : 0;

    journeys[i] = {
      passenger_id: `PAX-${String(100001 + i)}`,
      gender,
      age,
      loyalty,
      travel_purpose: travelPurpose,
      travel_class: travelClass,
      route: routeSpec.code,
      origin: routeSpec.origin,
      destination: routeSpec.destination,
      route_type: routeSpec.type,
      flight_distance: distance,
      departure_delay: depDelay,
      arrival_delay: arrDelay,
      fare_inr: fareInr,
      booking_channel: bookingChannel,
      travel_date: travelDate,
      travel_month: travelMonth,
      seat_comfort,
      online_boarding,
      inflight_entertainment,
      inflight_wifi,
      cleanliness,
      food_and_drink,
      leg_room,
      baggage_handling,
      checkin_service,
      onboard_service,
      avg_rating: avgRating,
      satisfaction: satisfiedBinary === 1 ? 'satisfied' : 'dissatisfied',
      satisfied_binary: satisfiedBinary,
      segment: 'Unassigned',
      hive_partition: `travel_month=${travelMonth}/travel_class=${travelClass.replace(' ', '_')}`,
    };
  }

  return journeys;
}
