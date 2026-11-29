import { useState } from 'react';
import { ArrowDown, ArrowUp, Award } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useActive, useEvaluation, useModels } from '../hooks/api';
import { axis, COLORS, CurveChart, tooltip } from '../components/charts';
import { Empty, ErrorMessage, number, Page, Panel, percent, Skeleton } from '../components/ui';
import type { ModelMetrics, Operating } from '../types';

const fields: { key: keyof ModelMetrics; title: string; display?: (x: number) => string }[] = [
  {key: 'precision', title: 'Precision', display: percent}, {key: 'recall', title: 'Recall', display: percent},
  {key: 'f1', title: 'F1'}, {key: 'average_precision', title: 'Avg. precision'}, {key: 'pr_auc', title: 'PR-AUC'},
  {key: 'roc_auc', title: 'ROC-AUC'}, {key: 'threshold', title: 'Threshold', display: percent},
  {key: 'training_seconds', title: 'Train (s)'}, {key: 'latency_ms', title: 'Latency (ms)'},
  {key: 'throughput', title: 'Rows/sec', display: number},
  {key: 'false_positive_rate', title: 'FPR', display: x => percent(x, 3)},
  {key: 'false_negative_rate', title: 'FNR', display: percent},
  {key: 'fp', title: 'False positives'}, {key: 'fn', title: 'Missed fraud'},
];

export function Confusion({ values }: { values: Operating }) {
  const [cell, setCell] = useState('tp');
  const items = [
    {key: 'tn' as const, title: 'True negatives', detail: 'Legitimate transactions below the review threshold.'},
    {key: 'fp' as const, title: 'False positives', detail: 'Legitimate transactions sent to review.'},
    {key: 'fn' as const, title: 'False negatives', detail: 'Labelled fraud below the review threshold.'},
    {key: 'tp' as const, title: 'True positives', detail: 'Labelled fraud sent to review.'},
  ];
  return <>
    <div className="confusion">{items.map(({key, title}) => <button key={key} aria-pressed={cell === key} onClick={() => setCell(key)}
      className={`${key === 'fp' || key === 'fn' ? 'caution' : 'correct'} ${cell === key ? 'selected' : ''}`}>
      <span>{title}</span><strong className="mono">{number(values[key])}</strong>
    </button>)}</div>
    <p className="fine-print">{items.find(item => item.key === cell)?.detail}</p>
  </>;
}

export default function Models() {
  const models = useModels();
  const active = useActive();
  const evaluation = useEvaluation();
  const [picked, setPicked] = useState('');
  const [curve, setCurve] = useState<'pr' | 'roc' | 'calibration'>('pr');
  const [sort, setSort] = useState<{key: keyof ModelMetrics; descending: boolean}>({key: 'average_precision', descending: true});
  const rows = [...(models.data?.items ?? [])].sort((a, b) => ((b.metrics[sort.key] ?? 0) - (a.metrics[sort.key] ?? 0)) * (sort.descending ? 1 : -1));
  const model = rows.find(r => r.id === (picked || active.data?.id)) ?? rows[0];
  const production = rows.find(r => r.id === active.data?.id);
  const series = model?.curves[curve] ? [
    { name: model.name + ' · ' + model.strategy, points: model.curves[curve], color: COLORS.green },
    ...(production && production.id !== model.id && production.curves[curve] ? [{name: 'Active · ' + production.name, points: production.curves[curve], color: '#DDDF00'}] : []),
  ] : [];
  const labels = {pr: ['Recall', 'Precision'], roc: ['False-positive rate', 'True-positive rate'], calibration: ['Predicted probability', 'Observed fraction']};
  return <Page title="Model comparison" description="Compare supervised and anomaly models on the same chronological validation window.">
    {models.error && <ErrorMessage error={models.error} />}
    {active.data && <div className="notice selection"><Award size={20}/><div><b>{active.data.name} · production model</b><p>{active.data.selection_reason}</p></div></div>}
    <div className="workspace-grid">
      <Panel title="Model curves" detail="Validation set" action={<select aria-label="Model curve" value={curve} onChange={e => setCurve(e.target.value as typeof curve)}>
        <option value="pr">Precision–recall</option><option value="roc">ROC</option><option value="calibration">Calibration</option></select>}>
        {models.isLoading ? <Skeleton /> : <div className="padded">
          <select aria-label="Model to compare" className="full-select" value={model?.id ?? ''} onChange={e => setPicked(e.target.value)}>
            {rows.map(row => <option key={row.id} value={row.id}>{row.name} · {row.strategy}</option>)}</select>
          {series.length ? <CurveChart series={series} xLabel={labels[curve][0]} yLabel={labels[curve][1]} /> :
            <Empty>Calibration curves require a calibrated supervised classifier.</Empty>}
        </div>}
      </Panel>
      <Panel title="Confusion matrix" detail={model ? `Validation · threshold ${percent(model.metrics.threshold, 2)}` : 'Validation threshold'}>
        <div className="padded">{model ? <Confusion values={model.metrics} /> : <Skeleton height={195} />}
          {model && <p className="fine-print">Illustrative cost <b>{number(model.metrics.cost)} units</b>. At the reference threshold ({percent(model.default_operating_point.threshold)}) the same configuration generated {number(model.default_operating_point.fp)} false alerts and missed {number(model.default_operating_point.fn)} frauds.</p>}
        </div>
      </Panel>
    </div>
    <Panel title="Benchmark results" detail="Trapezoidal PR-AUC integrates the curve. Average Precision weights precision by recall increments." className="table-panel">
      <div className="table-scroll"><table className="data-table models-table">
        <thead><tr><th>Model / training strategy</th>{fields.map(({key, title}) => <th key={key} aria-sort={sort.key === key ? sort.descending ? 'descending' : 'ascending' : 'none'}>
          <button className="sort-button" onClick={() => setSort({key, descending: sort.key === key ? !sort.descending : true})}>{title}{sort.key === key ? sort.descending ? <ArrowDown size={12}/> : <ArrowUp size={12}/> : null}</button></th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className={row.id === model?.id ? 'picked' : ''}>
          <td><button className="text-button" onClick={() => setPicked(row.id)}>{row.name}</button><div className="muted small">{row.strategy}{row.id === production?.id ? ' · active' : ''}</div></td>
          {fields.map(({key, display}) => <td key={key} className="mono">{display ? display(row.metrics[key] ?? 0) : number(row.metrics[key] ?? 0, 3)}</td>)}</tr>)}</tbody>
      </table></div>
    </Panel>
    <div className="workspace-grid">
      <Panel title="Global feature importance" detail="Mean absolute SHAP values on a validation sample">
        {evaluation.data ? <div className="chart importance-chart"><ResponsiveContainer width="100%" height="100%">
          <BarChart data={evaluation.data.importance.slice(0, 10)} layout="vertical" margin={{right: 22}}>
            <CartesianGrid stroke={COLORS.grid} horizontal={false} /><XAxis type="number" tick={axis}/><YAxis type="category" dataKey="feature" tick={axis} width={90}/>
            <Tooltip contentStyle={tooltip}/><Bar dataKey="importance" name="Mean |SHAP|" fill="#55A630" radius={[0, 3, 3, 0]} />
          </BarChart></ResponsiveContainer></div> : <Skeleton />}
      </Panel>
      <Panel title="Final holdout results" detail="Selected model and fixed validation thresholds">
        {evaluation.data ? <div className="padded"><dl className="detail-grid">
          <div><dt>Precision</dt><dd>{percent(evaluation.data.test.precision)}</dd></div>
          <div><dt>Recall</dt><dd>{percent(evaluation.data.test.recall)}</dd></div>
          <div><dt>Average Precision</dt><dd>{number(evaluation.data.test.average_precision, 4)}</dd></div>
          <div><dt>Trapezoidal PR-AUC</dt><dd>{number(evaluation.data.test.pr_auc, 4)}</dd></div>
        </dl><Confusion values={evaluation.data.test} /></div> : <Skeleton />}
      </Panel>
    </div>
  </Page>;
}
