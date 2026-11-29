import { useState } from 'react';
import { Download } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useQuery } from '@tanstack/react-query';
import { api, useDataset } from '../hooks/api';
import { axis, COLORS, tooltip } from '../components/charts';
import { Empty, ErrorMessage, number, Page, Panel, percent, Skeleton } from '../components/ui';
import type { Metrics } from '../types';

type Monitoring = Metrics & { sample_size: number; features: {feature: string; psi: number; shift_flag: boolean}[]; note: string; probability_histogram: number[] };

export default function Data() {
  const dataset = useDataset();
  const [feature, setFeature] = useState('Amount');
  const [group, setGroup] = useState<'split' | 'class'>('split');
  const [correlation, setCorrelation] = useState('Class');
  const monitoring = useQuery({queryKey: ['monitoring'], queryFn: () => api<Monitoring>('/api/monitoring'), refetchInterval: 15000});
  const data = dataset.data;
  const histogram = data?.features[feature];
  const sums = histogram && Object.fromEntries((['train', 'validation', 'fraud', 'legitimate'] as const).map(k => [k, histogram[k].reduce((a, b) => a + b, 0)]));
  const plotted = histogram?.edges.slice(0, -1).map((edge, i) => ({
    bin: number(edge, 3), train: histogram.train[i] / (sums?.train || 1),
    validation: histogram.validation[i] / (sums?.validation || 1),
    fraud: histogram.fraud[i] / (sums?.fraud || 1), legitimate: histogram.legitimate[i] / (sums?.legitimate || 1),
  })) ?? [];
  return <Page title="Data insights" description="Explore benchmark quality, class imbalance, and the feature distributions used in training.">
    {dataset.error && <ErrorMessage error={dataset.error} />}
    <section className="kpi-grid" aria-label="Benchmark quality">
      {[['Source transactions', data?.rows], ['Fraud labels', data?.fraud], ['Exact duplicates', data?.duplicates],
        ['Missing values', data ? Object.values(data.missing).reduce((a, b) => a + b, 0) : undefined]].map(([label, value]) =>
        <article className="panel kpi" key={label}><span className="muted">{label}</span><strong>{typeof value === 'number' ? number(value) : '—'}</strong></article>)}
    </section>
    <Panel title="Chronological split" detail={data ? `${percent(data.fraud / data.rows, 3)} fraud in the raw benchmark · ${number(data.usable_rows)} usable transactions` : 'Elapsed time orders all four intervals.'} className="table-panel">
      {data ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Window</th><th>Transactions</th><th>Fraud cases</th><th>Fraud fraction</th><th>Elapsed range (s)</th></tr></thead>
        <tbody>{Object.entries(data.splits).map(([name, split]) => <tr key={name}><td className="capitalize">{name}</td><td className="mono">{number(split.rows)}</td><td className="mono">{number(split.fraud)}</td>
          <td className="mono">{percent(split.fraud / split.rows, 3)}</td><td className="mono">{number(split.start)}–{number(split.end)}</td></tr>)}</tbody></table></div>
        : <Skeleton height={170}/>}
    </Panel>
    <div className="workspace-grid">
      <Panel title="Feature distribution" detail="Normalised frequencies · tails clipped to the training 1st/99th percentiles"
        action={<select aria-label="Feature distribution" value={feature} onChange={e => setFeature(e.target.value)}>{Object.keys(data?.features ?? {Amount: null}).map(k => <option key={k}>{k}</option>)}</select>}>
        <div className="padded"><div className="segmented compact"><button className={group === 'split' ? 'active' : ''} aria-pressed={group === 'split'} onClick={() => setGroup('split')}>Train vs. validation</button>
          <button className={group === 'class' ? 'active' : ''} aria-pressed={group === 'class'} onClick={() => setGroup('class')}>Fraud vs. legitimate</button></div>
          {data ? <div className="chart standard-chart"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={plotted} margin={{top: 15, right: 10, left: -13, bottom: 8}}>
              <CartesianGrid stroke={COLORS.grid} vertical={false}/><XAxis dataKey="bin" tick={axis} minTickGap={25}/><YAxis tick={axis} tickFormatter={v => percent(v, 0)}/>
              <Tooltip contentStyle={tooltip} formatter={v => percent(Number(v), 2)}/><Legend />
              <Bar dataKey={group === 'split' ? 'train' : 'legitimate'} name={group === 'split' ? 'Training' : 'Legitimate'} fill="#55A630" />
              <Bar dataKey={group === 'split' ? 'validation' : 'fraud'} name={group === 'split' ? 'Validation' : 'Fraud'} fill="#DDDF00" />
            </BarChart></ResponsiveContainer></div> : <Skeleton />}
        </div>
      </Panel>
      <Panel title="Feature correlation" detail="Pearson correlation · deduplicated benchmark"
        action={<select aria-label="Correlation feature" value={correlation} onChange={e => setCorrelation(e.target.value)}>{Object.keys(data?.correlation ?? {Class: null}).map(k => <option key={k}>{k}</option>)}</select>}>
        <div className="correlations">{Object.entries(data?.correlation[correlation] ?? {}).map(([key, value]) => <div className="correlation mono" key={key}
          title={`${key} × ${correlation}: ${value}`} style={{backgroundColor: value < 0 ? `rgba(221,223,0,${Math.abs(value) * .32})` : `rgba(85,166,48,${value * .48})`}}>
          <span>{key}</span><b>{value.toFixed(2)}</b></div>)}</div>
      </Panel>
    </div>
    <Panel title="Production-style monitoring" detail="Recent retained predictions compared with the training distribution"
      action={<a className="btn secondary" href="/api/monitoring?export=true"><Download size={15}/> Export JSON</a>} className="table-panel">
      {monitoring.error ? <ErrorMessage error={monitoring.error} /> : monitoring.data ? <>
        <div className="monitor-metrics">
          <span>API error rate <b>{percent(monitoring.data.api_error_rate)}</b></span>
          <span>Missing feature requests <b>{percent(monitoring.data.missing_feature_request_rate)}</b></span>
          <span>Alert frequency <b>{percent(monitoring.data.alert_frequency)}</b></span>
          <span>Sample <b>{number(monitoring.data.sample_size)}</b></span>
        </div>
        {monitoring.data.features.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Feature</th><th>Population stability index</th><th>Distribution shift</th></tr></thead>
          <tbody>{monitoring.data.features.slice(0, 8).map(row => <tr key={row.feature}><td className="mono">{row.feature}</td>
            <td className="mono">{number(row.psi, 4)}</td><td className={row.shift_flag ? 'warning-text' : 'muted'}>{row.shift_flag ? 'Flagged' : 'Below cutoff'}</td></tr>)}</tbody></table></div> : <Empty>At least 50 scored records are needed for drift estimates.</Empty>}
        <p className="fine-print padded">{monitoring.data.note}</p>
      </> : <Skeleton/>}
    </Panel>
  </Page>;
}
