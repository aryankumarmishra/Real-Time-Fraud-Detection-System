import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart as ChartIcon, ArrowRight, CircleCheck, Clock3, Database, Fingerprint, Gauge, ListFilter, Play, ScanLine, ShieldAlert, Workflow } from 'lucide-react';
import { useActive, useEvaluation, useHealth, useHistory, useMetrics } from '../hooks/api';
import { ActivityChart, COLORS, tooltip } from '../components/charts';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Count, Empty, ErrorMessage, number, Page, Panel, percent, Skeleton, TransactionsTable } from '../components/ui';
import { TransactionDrawer } from '../components/Explanation';
import type { Risk, Transaction } from '../types';

const riskKeys: Risk[] = ['Low risk', 'Requires review', 'High risk'];
const riskColors = ['#66ac3d', '#aacc00', '#dddf00'];
const stages = [
  { icon: ScanLine, title: 'Received', detail: 'Validate amount and PCA features.' },
  { icon: ListFilter, title: 'Features', detail: 'Transform amount and apply training scales.' },
  { icon: Workflow, title: 'Inference', detail: 'Score with the selected classifier.' },
  { icon: Gauge, title: 'Risk score', detail: 'Calibrate probability and score novelty.' },
  { icon: CircleCheck, title: 'Decision', detail: 'Apply the validated review thresholds.' },
];

export function Flow() {
  const [stage, setStage] = useState(0);
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  return <Panel title="How a transaction is scored" detail="Illustrative processing flow" className="flow-panel">
    <div className={`flow-track ${hidden ? 'paused' : ''}`}>
      {stages.map(({ icon: Icon, title }, i) => <button key={title} onClick={() => setStage(i)} className={`flow-step ${i === stage ? 'selected' : ''}`} aria-pressed={i === stage}>
        <Icon size={17}/><span>{title}</span>
      </button>)}
      <span className="flow-dot green" aria-hidden /><span className="flow-dot yellow" aria-hidden />
    </div>
    <div className="flow-detail" aria-live="polite">{stages[stage].detail}</div>
  </Panel>;
}

export default function Overview() {
  const metrics = useMetrics();
  const health = useHealth();
  const evaluation = useEvaluation();
  const active = useActive();
  const recent = useHistory({ risk: 'Flagged', limit: 5 }, 10000);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [mode, setMode] = useState<'replay' | 'recorded'>('replay');
  const m = metrics.data;
  const v = evaluation.data?.validation;
  const series = mode === 'replay' ? (m?.replay_activity ?? []) : (m?.activity ?? []);
  const distribution = riskKeys.map((name, i) => ({name, value: m?.risk[name] ?? 0, color: riskColors[i]}));
  const cards = [
    { label: 'Transactions processed', value: m ? <Count value={m.processed} /> : '—', icon: ScanLine, detail: 'Retained scoring events', tone: 'green' },
    { label: 'Flagged transactions', value: m ? <Count value={m.flagged} /> : '—', icon: ShieldAlert, detail: m ? `${percent(m.alert_frequency)} of scored events` : 'Review and high risk', tone: 'yellow' },
    { label: 'PR-AUC', value: v ? number(v.pr_auc, 3) : '—', icon: ChartIcon, detail: 'Trapezoidal · validation', tone: 'green' },
    { label: 'Avg. inference latency', value: m?.average_latency_ms == null ? '—' : <>{number(m.average_latency_ms, 3)} <small>ms</small></>, icon: Clock3, detail: m?.p95_latency_ms == null ? 'Measured model scoring' : `P95 ${number(m.p95_latency_ms, 3)} ms · measured`, tone: 'green' },
  ];
  return <Page title="Transaction overview" description="Monitor scoring activity, risk distribution, and model performance."
    action={<Link className="btn primary" to="/transactions"><Play size={15} fill="currentColor" /> Open transaction stream</Link>}>
    {metrics.error && <ErrorMessage error={metrics.error} />}
    <section className="kpi-grid" aria-label="Scoring metrics">{cards.map(({ label, value, icon: Icon, detail, tone }) => <article className="kpi panel" key={label}>
      <div className="kpi-top"><span>{label}</span><span className={`metric-icon ${tone}`}><Icon size={16} /></span></div>
      <strong>{value}</strong><div className="kpi-detail">{detail}</div>
    </article>)}</section>
    <div className="overview-grid">
      <Panel title="Transaction activity" detail={mode === 'replay' ? 'Historical replay · 2-minute dataset intervals' : 'Scoring events · latest 90 active minutes'}
        action={<div className="segmented" aria-label="Activity view">
          <button className={mode === 'replay' ? 'active' : ''} onClick={() => setMode('replay')} aria-pressed={mode === 'replay'}>Replay</button>
          <button className={mode === 'recorded' ? 'active' : ''} onClick={() => setMode('recorded')} aria-pressed={mode === 'recorded'}>Recorded</button>
        </div>}>
        {metrics.isLoading ? <Skeleton height={226} /> : series.length ? <ActivityChart data={series} /> : <Empty>Score or replay transactions to populate activity.</Empty>}
        <div className="chart-legend"><span><i style={{background: COLORS.green}}/> Scored</span><span><i style={{background: COLORS.yellow}}/> Flagged</span><span className="legend-aside">{mode === 'replay' ? 'Dataset time since first transaction' : 'Local time'}</span></div>
      </Panel>
      <Panel title="Risk distribution" detail="Current model · scored transactions">
        {metrics.isLoading ? <Skeleton height={192} /> : <div className="donut">
          <ResponsiveContainer width="100%" height="100%"><PieChart>
            <Pie data={m?.processed ? distribution : [{ name: 'No events', value: 1, color: '#2b4135' }]} dataKey="value" nameKey="name"
              innerRadius={61} outerRadius={76} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
              {(m?.processed ? distribution : [{ name: 'No events', color: '#2b4135' }]).map(x => <Cell key={x.name} fill={x.color}/>)}
            </Pie>
            <Tooltip contentStyle={tooltip} itemStyle={{color: '#f2f5f3'}} />
          </PieChart></ResponsiveContainer>
          <div className="donut-center"><strong>{m ? <Count value={m.processed} /> : '—'}</strong><span>Total events</span></div>
        </div>}
        <div className="risk-legend">{distribution.map(r => <div key={r.name}><span><i style={{ background: r.color }} />{r.name}</span><b className="mono">{m ? number(r.value) : '—'}</b><small>{m?.processed ? percent(r.value / m.processed, 1) : '—'}</small></div>)}</div>
      </Panel>
    </div>
    <section className="model-strip panel" aria-label="Active model">
      <span className="metric-icon green"><Fingerprint size={16} /></span>
      <div className="model-strip-title"><span>Active model</span><strong>{active.data?.name ?? '—'}</strong></div>
      <span className="version mono">{active.data ? `v${active.data.registry_version}` : '—'}</span>
      <div className="strip-stat"><span>Precision</span><b>{percent(v?.precision)}</b></div>
      <div className="strip-stat"><span>Recall</span><b>{percent(v?.recall)}</b></div>
      <div className="strip-stat"><span>Replay fraud detection</span><b title={m?.labeled_fraud ? `${m.detected_fraud} of ${m.labeled_fraud} labelled fraud events flagged` : undefined}>{percent(m?.fraud_detection_rate)}</b></div>
      <div className="strip-status"><span className={`status-dot ${health.data ? 'ok' : ''}`} />{health.data ? 'Operational' : health.isError ? 'Unavailable' : 'Checking'}</div>
    </section>
    <Panel title="Recent flagged transactions" detail="Requires review and high-risk scoring events"
      action={<Link className="btn quiet" to="/transactions">View transactions <ArrowRight size={15} /></Link>} className="table-panel">
      {recent.isLoading ? <Skeleton height={175} /> : recent.error ? <ErrorMessage error={recent.error} /> :
        recent.data?.items.length ? <TransactionsTable rows={recent.data.items} onSelect={setSelected} /> :
          <Empty><span>No flagged transactions in current history. <Link to="/analyze">Analyze a held-out example</Link>.</span></Empty>}
    </Panel>
    <div className="legend-inline"><Database size={15}/> Historical benchmark data · educational prototype<span>Transaction decisions are advisory.</span></div>
    <Flow />
    {selected && <TransactionDrawer row={selected} close={() => setSelected(null)} />}
  </Page>;
}
