import { useState } from 'react';
import { ChevronDown, Database, FlaskConical } from 'lucide-react';
import { useExperiments } from '../hooks/api';
import { ErrorMessage, number, Page, Panel, Skeleton } from '../components/ui';

export default function Experiments() {
  const experiment = useExperiments();
  const [metric, setMetric] = useState('average_precision');
  const rows = experiment.data?.runs ?? [];
  return <Page title="MLflow experiments" description="Inspect the recorded training runs, configurations, and model registry selection.">
    {experiment.error && <ErrorMessage error={experiment.error} />}
    {experiment.isLoading ? <Skeleton height={350} /> : <Panel title={experiment.data?.name ?? 'Experiment history'} detail={`${number(rows.length)} tracked runs · read-only export`}
      action={<select aria-label="Sort experiments by metric" value={metric} onChange={e => setMetric(e.target.value)}>
        <option value="average_precision">Average Precision</option><option value="pr_auc">PR-AUC</option><option value="recall">Recall</option><option value="roc_auc">ROC-AUC</option>
      </select>} className="experiments-panel">
      {[...rows].sort((a, b) => (b.metrics[metric] ?? 0) - (a.metrics[metric] ?? 0)).map(run => <details className="experiment-row" key={run.id}>
        <summary><span className="metric-icon green"><FlaskConical size={16}/></span>
          <span className="experiment-name"><b>{run.params.model ?? run.name}</b><small>{run.params.strategy} · {new Date(run.start).toLocaleString()}</small></span>
          {run.selected && <span className="version">Production</span>}
          <span className="run-score mono">{number(run.metrics[metric] ?? 0, 4)}</span><ChevronDown size={16} />
        </summary>
        <div className="experiment-details">
          <div className="mono muted"><Database size={14}/> {run.id}</div>
          <div className="experiment-columns">
            <div><h3>Parameters</h3><dl>{Object.entries(run.params).sort().map(([key, value]) => <div key={key}><dt>{key}</dt><dd className="mono">{value}</dd></div>)}</dl></div>
            <div><h3>Metrics</h3><dl>{Object.entries(run.metrics).sort().map(([key, value]) => <div key={key}><dt>{key}</dt><dd className="mono">{number(value, 5)}</dd></div>)}</dl></div>
          </div>
        </div>
      </details>)}
    </Panel>}
  </Page>;
}
