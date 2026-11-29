export type Risk = 'Low risk' | 'Requires review' | 'High risk';
export type Point = { x: number; y: number };
export type Features = Record<string, number>;
export type Transaction = {
  id: string; amount: number; probability: number; anomaly_score: number; risk: Risk;
  model_version: string; latency_ms: number; predicted_at: string; source: string;
  reference: number | null; label: number | null; status: string;
  thresholds: { review: number; high: number | null };
};
export type Operating = { threshold: number; tn: number; fp: number; fn: number; tp: number; precision: number; recall: number; cost: number };
export type ModelMetrics = Operating & { f1: number; average_precision: number; pr_auc: number; roc_auc: number;
  false_positive_rate: number; false_negative_rate: number; latency_ms: number; p95_ms: number; throughput: number; training_seconds: number; brier?: number };
export type Candidate = {
  id: string; name: string; kind: 'Supervised' | 'Anomaly'; strategy: string; run_id: string;
  metrics: ModelMetrics; curves: Record<string, Point[]>;
  thresholds: { review: number; high: number | null; review_validation: Operating; high_validation: Operating | null };
  default_operating_point: Operating;
};
export type Active = { id: string; name: string; version: string; registry_version: string;
  features: string[]; selection_reason: string; thresholds: Transaction['thresholds'] };
export type Activity = { time: string; scored: number; flagged: number };
export type Metrics = {
  processed: number; flagged: number; risk: Record<Risk, number>; detected_fraud: number;
  labeled_fraud: number; fraud_detection_rate: number | null; alert_frequency: number | null; average_latency_ms: number | null;
  p95_latency_ms: number | null; activity: Activity[]; replay_activity: Activity[];
  api_error_rate: number; server_error_rate: number; missing_feature_request_rate: number; version: string;
};
export type Costs = { missed_fraud: number; false_alert: number; manual_review: number };
export type Evaluation = {
  version: string; generated_at: string; git_commit: string; selected: string; selection_reason: string;
  test: Omit<ModelMetrics, 'latency_ms' | 'p95_ms' | 'throughput' | 'training_seconds'>;
  validation: ModelMetrics; test_curves: Record<string, Point[]>;
  importance: { feature: string; importance: number }[];
  anomaly: { explained_variance: number[]; points: (Point & { label: number; scores: Record<string, number> })[] };
  costs: Costs;
};
export type Insight = { edges: number[]; train: number[]; validation: number[]; fraud: number[]; legitimate: number[] };
export type Dataset = {
  rows: number; fraud: number; duplicates: number; conflicting_rows: number; usable_rows: number; sha256: string;
  missing: Record<string, number>; features: Record<string, Insight>;
  splits: Record<string, { rows: number; fraud: number; start: number; end: number }>;
  correlation: Record<string, Record<string, number>>; class_amount: Record<string, Record<string, number>>;
};
export type Explanation = {
  baseline: number; output: number; unit: string; probability: number; risk: Risk; note: string;
  contributions: { feature: string; contribution: number }[];
};
export type Experiment = { id: string; name: string; start: number; end: number | null;
  status: string; params: Record<string, string>; metrics: Record<string, number>; selected: boolean };
export type ExperimentHistory = { name: string; runs: Experiment[] };
export type Replay = { id: string; cursor: number; length: number; speed: number; running: boolean };
export type ReplaySession = Replay & { token: string };
export type StreamMessage = { type: 'prediction'; item: Transaction; stream: Replay }
  | { type: 'stream'; stream: Replay } | { type: 'heartbeat' | 'error' | 'backpressure'; message?: string };
