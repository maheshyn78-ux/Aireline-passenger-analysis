export type TravelClass = 'Business' | 'Eco Plus' | 'Economy';
export type TravelPurpose = 'Business travel' | 'Personal travel';
export type LoyaltyStatus = 'Loyal Customer' | 'disloyal Customer';
export type BookingChannel = 'Corporate Desk' | 'Direct Web' | 'Mobile App' | 'Travel Agent' | 'OTA';
export type SatisfactionLabel = 'satisfied' | 'dissatisfied';

export interface ServiceRatings {
  seat_comfort: number;
  online_boarding: number;
  inflight_entertainment: number;
  inflight_wifi: number;
  cleanliness: number;
  food_and_drink: number;
  leg_room: number;
  baggage_handling: number;
  checkin_service: number;
  onboard_service: number;
}

export interface PassengerJourney extends ServiceRatings {
  passenger_id: string;
  gender: 'Male' | 'Female';
  age: number;
  loyalty: LoyaltyStatus;
  travel_purpose: TravelPurpose;
  travel_class: TravelClass;
  route: string;
  origin: string;
  destination: string;
  route_type: 'Domestic' | 'International';
  flight_distance: number;
  departure_delay: number;
  arrival_delay: number;
  fare_inr: number;
  booking_channel: BookingChannel;
  travel_date: string;
  travel_month: string;
  avg_rating: number;
  satisfaction: SatisfactionLabel;
  satisfied_binary: 0 | 1;
  segment: string;
  hive_partition: string;
}

export interface SegmentProfile {
  segment: string;
  size: number;
  share_pct: number;
  avg_age: number;
  avg_distance: number;
  avg_fare: number;
  avg_rating: number;
  avg_delay: number;
  business_travel_pct: number;
  satisfaction_rate: number;
}

export interface ModelMetric {
  model: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  roc_auc: number;
  is_best: boolean;
}

export interface ConfusionMatrix {
  tn: number;
  fp: number;
  fn: number;
  tp: number;
  model: string;
}

export interface FeatureImportance {
  feature: string;
  label: string;
  importance: number;
}

export interface SilhouettePoint {
  k: number;
  score: number;
  selected: boolean;
}

export interface MLResults {
  trained_at: string;
  train_size: number;
  test_size: number;
  best_model: string;
  models: ModelMetric[];
  confusion_matrix: ConfusionMatrix;
  feature_importances: FeatureImportance[];
  silhouette_scores: SilhouettePoint[];
}

export interface AtRiskPassenger {
  passenger_id: string;
  travel_date: string;
  route: string;
  travel_class: TravelClass;
  travel_purpose: TravelPurpose;
  loyalty: LoyaltyStatus;
  age: number;
  fare_inr: number;
  departure_delay: number;
  avg_rating: number;
  online_boarding: number;
  inflight_entertainment: number;
  inflight_wifi: number;
  seat_comfort: number;
  segment: string;
  dissatisfaction_prob: number;
  actual_satisfaction: SatisfactionLabel;
  reasons: string[];
}

export interface SummaryKPIs {
  total_passengers: number;
  satisfied_count: number;
  dissatisfied_count: number;
  satisfaction_rate: number;
  avg_departure_delay: number;
  total_revenue_inr: number;
  avg_service_rating: number;
  avg_age: number;
  avg_distance_km: number;
  routes_count: number;
  months_count: number;
}

export interface HiveTableMeta {
  database: string;
  table: string;
  table_type: 'EXTERNAL_TABLE' | 'MANAGED_TABLE';
  storage_format: string;
  partition_keys: string[];
  partition_count: number;
  row_count: number;
  hdfs_location: string;
  last_etl_sync: string;
  columns: { name: string; type: string; comment: string }[];
}

export interface HiveQueryResponse {
  query: string;
  engine: string;
  partitions_scanned: number;
  rows_scanned: number;
  execution_ms: number;
  stages: { stage: string; status: string; duration_ms: number }[];
  columns: string[];
  rows: Record<string, string | number>[];
}

export interface MongoCollectionMeta {
  database: string;
  collection: string;
  document_count: number;
  indexes: { name: string; keys: Record<string, 1 | -1>; unique?: boolean }[];
}

export interface MongoPipelineResponse {
  collection: string;
  pipeline: Record<string, unknown>[];
  execution_ms: number;
  docs_examined: number;
  results: Record<string, unknown>[];
}
