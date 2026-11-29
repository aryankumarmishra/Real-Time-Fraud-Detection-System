import { motion, useReducedMotion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowDown, ArrowUp, Gauge } from 'lucide-react';
import { api } from '../hooks/api';
import type { Explanation, Transaction } from '../types';
import { amount, Badge, Drawer, Empty, ErrorMessage, number, Panel, percent, Skeleton } from './ui';

export function ExplanationView({ data }: { data: Explanation }) {
  const reduced = useReducedMotion();
  const top = data.contributions.slice(0, 9);
  const rest = data.contributions.slice(top.length).reduce((sum, item) => sum + item.contribution, 0);
  let current = data.baseline;
  const waterfall = [...top, { feature: 'Other features', contribution: rest }].map(item => {
    const start = current;
    current += item.contribution;
    return { ...item, start, end: current };
  });
  const low = Math.min(...waterfall.flatMap(v => [v.start, v.end]));
  const high = Math.max(...waterfall.flatMap(v => [v.start, v.end]));
  const position = (v: number) => 100 * (v - low) / Math.max(high - low, .00001);
  return <div className="explanation">
    <div className="explain-summary"><span>Baseline <b className="mono">{number(data.baseline, 3)}</b></span><span>Model output <b className="mono">{number(data.output, 3)}</b></span></div>
    <p className="muted">SHAP waterfall · {data.unit}</p>
    {waterfall.map(item => <div key={item.feature} className="waterfall-row">
      <span className="mono">{item.feature}</span><div className="waterfall-track">
        <motion.i className={item.contribution >= 0 ? 'positive' : 'negative'} style={{ left: `${position(Math.min(item.start, item.end))}%` }}
          initial={reduced ? false : { width: 0 }} animate={{ width: `${Math.abs(position(item.end) - position(item.start))}%` }} transition={{ duration: .23 }} />
      </div><span className={`mono contribution ${item.contribution >= 0 ? 'up' : 'down'}`}>
        {item.contribution >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}{number(item.contribution, 3)}
      </span>
    </div>)}
    <details><summary>All feature contributions</summary><div className="contribution-list">{data.contributions.map(item =>
      <span key={item.feature} className="mono">{item.feature} <b>{number(item.contribution, 4)}</b></span>)}</div></details>
    <p className="fine-print">{data.note}</p>
  </div>;
}

export function PredictionSummary({ row }: { row: Transaction }) {
  const reduced = useReducedMotion();
  return <div className="prediction-summary">
    <div className="prediction-score"><span>Calibrated fraud probability</span><strong>{percent(row.probability, 2)}</strong><Badge risk={row.risk} /></div>
    <div className="meter" role="meter" aria-label="Fraud probability" aria-valuemin={0} aria-valuemax={1} aria-valuenow={row.probability}>
      <motion.i className={row.risk === 'High risk' ? 'high' : 'positive'} initial={reduced ? false : { width: 0 }} animate={{ width: percent(row.probability, 3) }} transition={{ duration: .25 }} />
      <span title="Review threshold" style={{ left: percent(row.thresholds.review, 3) }} />
      {row.thresholds.high != null && <span title="High-risk threshold" style={{ left: percent(row.thresholds.high, 3) }} />}
    </div>
    <dl className="detail-grid">
      <div><dt><Gauge size={14} />Anomaly percentile</dt><dd>{percent(row.anomaly_score, 2)}</dd></div>
      <div><dt><Activity size={14} />Scoring latency</dt><dd>{number(row.latency_ms, 3)} ms</dd></div>
      <div><dt>Amount</dt><dd>{amount(row.amount)}</dd></div>
      <div><dt>Model version</dt><dd className="mono small">{row.model_version}</dd></div>
    </dl>
  </div>;
}

export function TransactionDrawer({ row, close }: { row: Transaction; close: () => void }) {
  const explanation = useQuery({ queryKey: ['explanation', row.id], enabled: row.reference !== null,
    queryFn: () => api<Explanation>(`/api/transactions/${row.id}/explanation`) });
  return <Drawer title="Transaction details" close={close}>
    <div className="mono muted">{row.id} · {row.source === 'replay' ? 'Historical replay' : row.source}</div>
    <PredictionSummary row={row} />
    <Panel title="Model explanation">
      {row.reference === null ? <Empty>For submitted transactions, SHAP explanations are available in Transaction Analyzer.</Empty> :
        explanation.isLoading ? <Skeleton height={170} /> : explanation.error ? <ErrorMessage error={explanation.error} /> :
          explanation.data && <ExplanationView data={explanation.data} />}
    </Panel>
    {row.label !== null && <p className="fine-print">Benchmark label · {row.label ? 'Verified fraud' : 'Legitimate'}.</p>}
  </Drawer>;
}
