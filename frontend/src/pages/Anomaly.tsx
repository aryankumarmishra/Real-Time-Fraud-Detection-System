import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { axis, COLORS, tooltip } from '../components/charts';
import { ErrorMessage, number, Page, Panel, percent, Skeleton } from '../components/ui';
import { useEvaluation, useModels } from '../hooks/api';

export default function Anomaly() {
  const [selected, setSelected] = useState('isolation_forest');
  const models = useModels();
  const evaluation = useEvaluation();
  const options = models.data?.items.filter(x => x.kind === 'Anomaly') ?? [];
  const model = options.find(x => x.id === selected);
  const anomaly = evaluation.data?.anomaly;
  const [custom, setCustom] = useState<number | null>(null);
  const threshold = custom ?? model?.metrics.threshold ?? 1;
  const {normal, flagged, histogram} = useMemo(() => {
    const points = (anomaly?.points ?? []).map(x => ({x: x.x, y: x.y, score: x.scores[selected]}));
    const bins = Array.from({length: 10}, (_, i) => ({range: percent(i / 10, 0), count: 0}));
    for (const p of points) bins[Math.min(9, Math.floor(p.score * 10))].count++;
    return { normal: points.filter(p => p.score < threshold), flagged: points.filter(p => p.score >= threshold), histogram: bins };
  }, [anomaly, selected, threshold]);
  return <Page title="Anomaly detection" description="Explore the relative novelty of historical transactions across three unsupervised detectors."
    action={<select aria-label="Anomaly detector" value={selected} onChange={event => {setSelected(event.target.value); setCustom(null);}}>
      {options.length ? options.map(x => <option key={x.id} value={x.id}>{x.name}</option>) : <option value="isolation_forest">Isolation Forest</option>}</select>}>
    {(models.error || evaluation.error) && <ErrorMessage error={models.error || evaluation.error} />}
    <div className="workspace-grid anomaly-grid">
      <Panel title="Transaction projection" detail={anomaly ? `Two PCA components · ${percent(anomaly.explained_variance.reduce((a, b) => a + b, 0))} of transformed variance` : 'Two-dimensional PCA projection'}>
        {evaluation.isLoading ? <Skeleton height={360} /> : <div className="chart scatter-chart"><ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{top: 20, right: 25, left: 6, bottom: 20}}>
            <CartesianGrid stroke={COLORS.grid}/><XAxis type="number" dataKey="x" name="PC 1" tick={axis}/><YAxis type="number" dataKey="y" name="PC 2" tick={axis}/>
            <ZAxis range={[14, 14]}/><Tooltip contentStyle={tooltip} formatter={v => number(Number(v), 3)} />
            <Scatter name="Below cutoff" data={normal} fill="#55A630" fillOpacity={.63} isAnimationActive={false}/>
            <Scatter name="Anomalous" data={flagged} fill="#DDDF00" isAnimationActive={false} />
          </ScatterChart></ResponsiveContainer></div>}
        <div className="chart-legend"><span><i style={{background: '#55A630'}}/> Below cutoff</span><span><i style={{background: '#DDDF00'}}/> Anomalous</span></div>
      </Panel>
      <Panel title="Novelty cutoff" detail="Training-reference percentile">
        <div className="padded threshold-controls">
          <div className="slider-title"><label htmlFor="anomaly-cutoff">Score cutoff</label><strong className="mono">{percent(threshold, 2)}</strong></div>
          <input id="anomaly-cutoff" type="range" min="0" max="1" step=".001" value={threshold} onChange={e => setCustom(Number(e.target.value))} />
          <button className="btn quiet" onClick={() => setCustom(null)} disabled={custom === null}>Use validation cutoff</button>
          <dl className="detail-grid"><div><dt>Projected records</dt><dd>{number(normal.length + flagged.length)}</dd></div><div><dt>Above cutoff</dt><dd>{number(flagged.length)}</dd></div>
            <div><dt>Validation AP</dt><dd>{model ? number(model.metrics.average_precision, 4) : '—'}</dd></div><div><dt>Validation ROC-AUC</dt><dd>{model ? number(model.metrics.roc_auc, 4) : '—'}</dd></div></dl>
          <p className="fine-print">PCA is fitted on training features for visualisation. The models score in the full transformed feature space. Nearby points in the plot indicate proximity in two components.</p>
        </div>
      </Panel>
    </div>
    <Panel title="Anomaly score distribution" detail="Training-reference percentiles on the projected validation sample">
      <div className="chart standard-chart"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={histogram} margin={{top: 14, right: 25, left: 0, bottom: 12}}><CartesianGrid stroke={COLORS.grid} vertical={false}/>
          <XAxis dataKey="range" tick={axis}/><YAxis tick={axis}/><Tooltip contentStyle={tooltip}/>
          <Bar dataKey="count" name="Transactions" fill="#80B918" radius={[4, 4, 0, 0]}/></BarChart>
      </ResponsiveContainer></div>
    </Panel>
  </Page>;
}
