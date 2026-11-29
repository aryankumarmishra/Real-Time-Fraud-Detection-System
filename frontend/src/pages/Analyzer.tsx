import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, ScanLine, Upload } from 'lucide-react';
import Papa from 'papaparse';
import { post, useActive, useExamples } from '../hooks/api';
import { ExplanationView, PredictionSummary } from '../components/Explanation';
import { Empty, ErrorMessage, Page, Panel, Skeleton, Spinner, TransactionsTable } from '../components/ui';
import type { Explanation, Features, Transaction } from '../types';

const leads = ['Time', 'Amount'];
export function validateFields(schema: string[], values: Record<string, string>): Features {
  return Object.fromEntries(schema.map(name => {
    const raw = values[name]?.trim();
    const value = Number(raw);
    if (!raw || !Number.isFinite(value)) throw new Error(`${name} needs a finite numeric value.`);
    if (leads.includes(name) && value < 0) throw new Error(`${name} must be nonnegative.`);
    return [name, value];
  }));
}
export function loadCsv(text: string, schema: string[]) {
  const result = Papa.parse<Record<string, string>>(text, { header: true, delimiter: ',', skipEmptyLines: 'greedy', transformHeader: h => h.trim() });
  if (result.errors.length) throw new Error(result.errors[0].message);
  const fields = result.meta.fields ?? [];
  if (fields.length !== schema.length || schema.some(x => !fields.includes(x))) throw new Error('CSV must include exactly Time, V1–V28 and Amount.');
  if (!result.data.length || result.data.length > 100) throw new Error('CSV must contain 1–100 transactions.');
  return result.data.map((row, index) => {
    try { return validateFields(schema, row); }
    catch (error) { throw new Error(`CSV row ${index + 2}. ${(error as Error).message}`); }
  });
}

function save(rows: Transaction[]) {
  const csv = Papa.unparse(rows.map(({id, amount, probability, anomaly_score, risk, model_version, latency_ms, predicted_at}) => ({id, amount, probability, anomaly_score, risk, model_version, latency_ms, predicted_at})));
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv'}));
  const link = document.createElement('a');
  link.href = url; link.download = 'fraudlens-predictions.csv'; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Analyzer() {
  const active = useActive();
  const examples = useExamples();
  const cache = useQueryClient();
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [values, setValues] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [example, setExample] = useState('');
  const [selected, setSelected] = useState(0);
  const schema = active.data?.features ?? [];
  const scoring = useMutation({
    mutationFn: async (requested: 'single' | 'batch') => {
      if (!schema.length) throw new Error('Model schema is unavailable.');
      if (requested === 'single') {
        const features = validateFields(schema, values);
        return { rows: [await post<Transaction>('/api/predict', features)], entries: [features] };
      }
      if (!file) throw new Error('Choose a CSV file.');
      if (file.size > 256 * 1024) throw new Error('CSV exceeds 256 KiB.');
      const entries = loadCsv(await file.text(), schema);
      const result = await post<{items: Transaction[]}>('/api/predict/batch', {transactions: entries});
      return {rows: result.items, entries};
    },
    onSuccess: () => {
      setSelected(0);
      explain.reset();
      void cache.invalidateQueries({queryKey: ['metrics']});
      void cache.invalidateQueries({queryKey: ['transactions']});
    },
  });
  const explain = useMutation({mutationFn: (features: Features) => post<Explanation>('/api/explain', features)});
  const result = scoring.data?.rows[selected];
  function switchMode(view: 'single' | 'batch') {
    setMode(view); scoring.reset(); explain.reset();
  }
  return <Page title="Transaction analyzer" description="Score a transaction or a CSV using the active calibrated model.">
    <div className="workspace-grid analyzer-grid">
      <Panel title="Transaction input" detail={active.data ? active.data.name + ' · 30 input fields' : 'Model feature schema'}
        action={<div className="segmented"><button aria-pressed={mode === 'single'} className={mode === 'single' ? 'active' : ''} disabled={scoring.isPending} onClick={() => switchMode('single')}>Single</button>
          <button aria-pressed={mode === 'batch'} className={mode === 'batch' ? 'active' : ''} disabled={scoring.isPending} onClick={() => switchMode('batch')}>Batch CSV</button></div>}>
        {active.isLoading ? <Skeleton height={330} /> : active.error ? <ErrorMessage error={active.error} /> :
          <form className="analyzer-form" onSubmit={e => {e.preventDefault(); scoring.mutate(mode);}}>
            {mode === 'single' ? <>
              <label className="field"><span>Benchmark example</span><select value={example} onChange={e => {
                setExample(e.target.value);
                const row = examples.data?.find(item => String(item.index) === e.target.value);
                setValues(row ? Object.fromEntries(Object.entries(row.features).map(([k, value]) => [k, String(value)])) : {});
              }}><option value="">Enter features manually</option>{examples.data?.map(item => <option key={item.index + item.name} value={item.index}>{item.name}</option>)}</select></label>
              {examples.error && <ErrorMessage error={examples.error} />}
              <div className="feature-pair">{leads.map(name => <label className="field" key={name}>
                <span>{name === 'Time' ? 'Elapsed time (seconds)' : 'Amount (EUR)'}</span>
                <input type="number" step="any" min="0" required value={values[name] ?? ''} onChange={e => setValues({...values, [name]: e.target.value})} /></label>)}</div>
              <div className="field-subhead"><h3>PCA features</h3><span>V1–V28 · anonymised</span></div>
              <div className="feature-grid">{schema.filter(name => !leads.includes(name)).map(name => <label className="field" key={name}><span>{name}</span>
                <input type="number" step="any" required value={values[name] ?? ''} onChange={e => setValues({...values, [name]: e.target.value})} /></label>)}</div>
            </> : <label className="file-input"><Upload size={24} /><b>{file?.name ?? 'Choose a transaction CSV'}</b><small>1–100 rows · 256 KiB maximum</small>
              <input type="file" accept=".csv,text/csv" onChange={e => {setFile(e.target.files?.[0] ?? null); scoring.reset();}} /></label>}
            {scoring.error && <ErrorMessage error={scoring.error} />}
            <button className="btn primary" type="submit" disabled={scoring.isPending}>{scoring.isPending ? <Spinner /> : mode === 'single' ? <ScanLine size={17} /> : <FileSpreadsheet size={16} />}
              {scoring.isPending ? 'Running inference' : mode === 'single' ? 'Analyze transaction' : 'Score CSV'}</button>
          </form>}
      </Panel>
      <Panel title="Analysis result" detail="Risk classification and score attribution"
        action={scoring.data && <button className="btn quiet" onClick={() => save(scoring.data.rows)}><Download size={14}/> CSV</button>}>
        <div className="analyzer-result">
          {scoring.isPending ? <Skeleton height={200} /> : result ? <>
            <div className="mono small muted">{result.id}</div><PredictionSummary row={result} />
            <button className="btn secondary" onClick={() => explain.mutate(scoring.data!.entries[selected])} disabled={explain.isPending}>{explain.isPending ? <Spinner /> : <ScanLine size={15}/>} Load SHAP explanation</button>
            {explain.error && <ErrorMessage error={explain.error} />}
            {explain.data && <ExplanationView data={explain.data} />}
          </> : <Empty>Run an analysis to see the predicted risk score and explanation.</Empty>}
        </div>
      </Panel>
    </div>
    {scoring.data && scoring.data.rows.length > 1 && <Panel title="Batch predictions" className="table-panel" detail="Select a transaction to inspect its scoring details.">
      <TransactionsTable rows={scoring.data.rows} onSelect={row => {setSelected(scoring.data!.rows.findIndex(x => x.id === row.id)); explain.reset();}} />
    </Panel>}
  </Page>;
}
