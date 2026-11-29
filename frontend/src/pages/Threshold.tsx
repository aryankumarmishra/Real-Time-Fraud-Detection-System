import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { post, useActive, useEvaluation } from '../hooks/api';
import { axis, COLORS, CurveChart, tooltip } from '../components/charts';
import { ErrorMessage, number, Page, Panel, percent, Skeleton } from '../components/ui';
import { Confusion } from './Models';
import type { Costs, Operating } from '../types';

const costNames: Record<keyof Costs, string> = {missed_fraud: 'Missed fraud', false_alert: 'False alert', manual_review: 'Manual review'};
type Simulation = { current: Operating; curve: Operating[]; sample_size: number; default_threshold: number; costs: Costs };

export default function Threshold() {
  const active = useActive();
  const evaluation = useEvaluation();
  const [override, setOverride] = useState<number | null>(null);
  const [custom, setCustom] = useState<Partial<Costs>>({});
  const baseline = active.data?.thresholds.review;
  const value = override ?? baseline ?? 0;
  const [debounced, setDebounced] = useState({threshold: value, ...custom});
  useEffect(() => {
    const timer = setTimeout(() => setDebounced({threshold: value, ...custom}), 150);
    return () => clearTimeout(timer);
  }, [value, custom]);
  const simulation = useQuery({ queryKey: ['simulate', debounced], enabled: baseline != null,
    queryFn: () => post<Simulation>('/api/threshold/simulate', debounced), placeholderData: previous => previous });
  const metrics = simulation.data?.current;
  const curve = simulation.data?.curve ?? [];

  return <Page title="Threshold simulator" description="Compare review trade-offs on saved validation predictions." action={<button className="btn secondary" onClick={() => {setOverride(null); setCustom({});}}><RotateCcw size={15} /> Restore defaults</button>}>
    {active.error && <ErrorMessage error={active.error} />}
    <div className="workspace-grid">
      <Panel title="Review policy" detail={simulation.data ? `${number(simulation.data.sample_size)} chronological validation rows` : 'Chronological validation'}>
        <div className="padded threshold-controls">
          <div className="slider-title"><label htmlFor="threshold-slider">Review threshold</label><strong className="mono">{percent(value, 3)}</strong></div>
          <input id="threshold-slider" type="range" min={0} max={1} step={.0001} value={value} onChange={e => setOverride(Number(e.target.value))}/>
          <div className="slider-labels"><span>0%</span><span>100%</span></div>
          <label className="field inline-field"><span>Exact fraction</span><input type="number" aria-label="Exact threshold" min={0} max={1} step="any" value={Number(value.toFixed(6))} onChange={e => setOverride(Math.min(1, Math.max(0, Number(e.target.value))))} /></label>
          <div className="field-subhead"><h3>Illustrative cost per event</h3><span>Cost units</span></div>
          <div className="cost-inputs">{(Object.keys(costNames) as (keyof Costs)[]).map(key => <label key={key} className="field">
            <span>{costNames[key]}</span><input type="number" min={0} max={10000000} step="any" value={custom[key] ?? evaluation.data?.costs[key] ?? ''} onChange={e => setCustom({...custom, [key]: Math.max(0, Math.min(1e7, Number(e.target.value)))})} /></label>)}</div>
          <p className="fine-print">Costs include a manual review for each flag. Changes apply to this simulation.</p>
        </div>
      </Panel>
      <Panel title="Estimated operational impact" detail="Based on verified validation labels">
        <div className="padded">
          {simulation.error ? <ErrorMessage error={simulation.error} /> : !metrics ? <Skeleton /> : <>
            <dl className="detail-grid threshold-stats">
              <div><dt>Precision</dt><dd>{percent(metrics.precision)}</dd></div><div><dt>Recall</dt><dd>{percent(metrics.recall)}</dd></div>
              <div><dt>Estimated cost</dt><dd>{number(metrics.cost, 2)} <small>units</small></dd></div>
              <div><dt>Review volume</dt><dd>{number(metrics.tp + metrics.fp)}</dd></div>
            </dl><Confusion values={metrics} />
          </>}
        </div>
      </Panel>
    </div>
    <div className="workspace-grid">
      <Panel title="Precision and recall" detail="Validation operating points by threshold">
        <div className="padded">{curve.length ? <CurveChart xLabel="Threshold" yLabel="Rate" series={[
          {name: 'Precision', color: COLORS.yellow, points: curve.map(x => ({x: x.threshold, y: x.precision}))},
          {name: 'Recall', color: COLORS.green, points: curve.map(x => ({x: x.threshold, y: x.recall}))},
        ]}/> : <Skeleton />}</div>
      </Panel>
      <Panel title="Cost by threshold" detail="Selected validation operating points">
        <div className="chart standard-chart"><ResponsiveContainer width="100%" height="100%">
          <BarChart data={curve} margin={{left: 7, right: 22, top: 15}}>
            <CartesianGrid stroke={COLORS.grid} vertical={false}/><XAxis dataKey="threshold" tick={axis} tickFormatter={v => percent(v, 0)} minTickGap={25}/>
            <YAxis tick={axis} tickFormatter={v => Number(v).toLocaleString('en', {notation: 'compact'})}/><Tooltip contentStyle={tooltip} labelFormatter={v => percent(Number(v), 2)}/>
            <Bar dataKey="cost" name="Cost units" fill="#80B918" radius={[3, 3, 0, 0]}/>
          </BarChart></ResponsiveContainer></div>
      </Panel>
    </div>
  </Page>;
}
