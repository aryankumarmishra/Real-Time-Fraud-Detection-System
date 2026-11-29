import { useState } from 'react';
import { Check, Copy, ExternalLink, Github } from 'lucide-react';
import { useActive, useEvaluation, useHistory } from '../hooks/api';
import { number, Page, Panel, percent } from '../components/ui';
import { Flow } from './Overview';

export const REPO = 'https://github.com/aryankumarmishra/Real-Time-Fraud-Detection-System';
const endpoints = [
  ['GET','/api/health','Service health and loaded version'], ['GET','/api/models','Validation benchmark configurations'], ['GET','/api/models/active','Active model, feature schema and thresholds'],
  ['POST','/api/predict','Score one transaction'], ['POST','/api/predict/batch','Score 1–100 transactions'], ['POST','/api/explain','SHAP attribution for one transaction'],
  ['GET','/api/transactions','Filter and page the prediction ledger'], ['GET','/api/metrics','Activity, risk and latency aggregates'], ['GET','/api/evaluation','Frozen test report and global SHAP'],
  ['GET','/api/experiments','Read-only MLflow experiment snapshot'], ['GET','/api/dataset/insights','Dataset quality and distributions'], ['GET','/api/dataset/examples','Anonymised held-out examples'],
  ['POST','/api/threshold/simulate','Cost and classification at a validation threshold'],
  ['POST','/api/stream/session','Create a private replay control session'], ['POST','/api/stream/start','Start or change replay speed'], ['POST','/api/stream/pause','Pause replay'], ['POST','/api/stream/reset','Reset replay cursor'],
  ['WS','/ws/transactions','Session-scoped predictions, alerts and stream status'],
  ['GET','/api/monitoring','Drift and score distribution. Add ?export=true to download JSON.'],
];
function Code({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="code-block"><button className="icon-button" aria-label={copied ? 'Copied' : 'Copy example'} onClick={async () => {
    try {await navigator.clipboard.writeText(children); setCopied(true); setTimeout(() => setCopied(false), 1800);} catch {setCopied(false);}
  }}>{copied ? <Check size={16}/> : <Copy size={16}/>}</button><pre>{children}</pre></div>;
}

export function ApiDocs() {
  const origin = location.origin;
  const example = useHistory({source: 'replay', limit: 1}).data?.items[0];
  return <Page title="API documentation" description="Integrate scoring, explanations, and replay through the JSON API."
    action={<a className="btn primary" href="/docs" target="_blank" rel="noreferrer">Open Swagger <ExternalLink size={15}/></a>}>
    <div className="workspace-grid">
      <Panel title="cURL" detail="Score an actual benchmark example">
        <Code>{`BASE=${origin}
curl -fsS "$BASE/api/dataset/examples" |
  jq '.[0].features' |
  curl -fsS -X POST "$BASE/api/predict" \\
    -H 'Content-Type: application/json' -d @-`}</Code>
      </Panel>
      <Panel title="Python" detail="Load sample features, then score and explain">
        <Code>{`import requests

base = "${origin}"
examples = requests.get(f"{base}/api/dataset/examples", timeout=10)
examples.raise_for_status()
features = examples.json()[0]["features"]
response = requests.post(f"{base}/api/predict", json=features, timeout=10)
response.raise_for_status()
print(response.json())`}</Code>
      </Panel>
    </div>
    <Panel title="Endpoint reference" detail="Public requests use application/json for request bodies." className="table-panel">
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Method</th><th>Path</th><th>Description</th></tr></thead>
        <tbody>{endpoints.map(([method, path, detail]) => <tr key={path}><td><span className={'method ' + method.toLowerCase()}>{method}</span></td><td className="mono">{path}</td><td>{detail}</td></tr>)}</tbody></table></div>
    </Panel>
    <div className="workspace-grid">
      <Panel title="Authentication and limits"><div className="padded prose">
        <p>Prediction and read endpoints are public. Replay controls require <code>X-Replay-ID</code> and <code>X-Replay-Token</code> from session creation. The socket offers <code>fraudlens</code>, the session ID and the token as subprotocols.</p>
        <p>Per source address and server minute, the service accepts 240 reads, 90 writes, 20 explanation POSTs, and 8 replay session creations. Bodies are capped at 256 KiB. The scoring pool has two workers and an eight-second response deadline.</p>
        <p>Administrative retention requires a configured bearer credential. The MLflow server and promotion CLI are private.</p>
      </div></Panel>
      <Panel title="Response and error examples"><div className="padded prose"><p>Successful scoring returns the transaction ID, calibrated probability, anomaly percentile, decision, model version, latency, timestamp, and explanation route.</p>
        {example && <Code>{JSON.stringify({
          transaction_id: example.id, probability: example.probability, anomaly_score: example.anomaly_score,
          risk: example.risk, model_version: example.model_version, latency_ms: example.latency_ms,
          predicted_at: example.predicted_at,
        }, null, 2)}</Code>}
        <Code>{`{
  "error": {
    "code": "validation_error",
    "message": "Check the submitted fields.",
    "fields": [{"field": "body.Amount",
                "message": "Field required",
                "type": "missing"}]
  }
}`}</Code>
        <p><code>401</code> replay credentials · <code>413</code> request size · <code>422</code> input validation · <code>429</code> rate limit · <code>503</code> capacity · <code>504</code> timeout.</p>
      </div></Panel>
    </div>
  </Page>;
}

export function About() {
  const evaluation = useEvaluation();
  const active = useActive();
  return <Page title="About FraudLens" description="An educational prototype for cost-sensitive transaction screening and model evaluation."
    action={<a className="btn secondary" href={REPO} target="_blank" rel="noreferrer"><Github size={16}/> GitHub repository <ExternalLink size={14}/></a>}>
    <Flow/>
    <div className="workspace-grid">
      <Panel title="Problem and approach"><div className="padded prose">
        <p>Fraud labels are rare. FraudLens uses a calibrated classifier to assign review priorities, with an independently trained Isolation Forest to show transaction novelty.</p>
        <p>The ULB benchmark describes two days of European cardholder transactions in September 2013. Features include elapsed seconds, EUR amount, and V1–V28, which are anonymised principal components. Their original financial meanings are unknown.</p>
        <p>Exact duplicates are removed. Chronological windows keep fitting, probability calibration, threshold selection and final evaluation separate. Preprocessing and resampling are fitted inside training.</p>
        <a href="https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud" target="_blank" rel="noreferrer">ULB Credit Card Fraud Detection dataset</a>
      </div></Panel>
      <Panel title="Evaluation and limitations"><div className="padded prose">
        {evaluation.data && active.data && <p><b>{active.data.name}</b> achieved held-out Average Precision <b>{number(evaluation.data.test.average_precision, 4)}</b>, PR-AUC <b>{number(evaluation.data.test.pr_auc, 4)}</b>, precision <b>{percent(evaluation.data.test.precision)}</b>, and recall <b>{percent(evaluation.data.test.recall)}</b>.</p>}
        <p>Model selection minimises illustrative operational cost on validation data. Fraud prevalence and feature distributions can change over time. A shift flag measures distribution change.</p>
        <p>Historical replay uses anonymised benchmark records. Risk categories are advisory. The prototype has no payment-system integration and carries no banking security certification.</p>
      </div></Panel>
      <Panel title="Architecture and security"><div className="padded prose">
        <p>React, TypeScript, Vite, Tailwind, Framer Motion and Recharts render the dashboard. FastAPI serves the application, bounded inference and session-scoped WebSockets. SQLAlchemy writes scoring events to SQLite or PostgreSQL.</p>
        <p>Scikit-learn, XGBoost, Imbalanced-learn and SHAP support benchmark training and explanations. MLflow records runs and versioned models. The public site reads a frozen summary.</p>
        <p>Requests accept numerical benchmark features only. Prediction history stores the amount, result, version, timestamp and feature-bin indices. Replay controls use an expiring session capability.</p>
      </div></Panel>
      <Panel title="Developer"><div className="padded prose">
        <h3>Aryan Kumar Mishra</h3><p>B.Tech CSE — Artificial Intelligence and Machine Learning Student</p>
        <div className="profile-links">
          <a href="mailto:mishraavyan3@gmail.com">Email</a><a href="https://github.com/aryankumarmishra" target="_blank" rel="noreferrer">GitHub</a>
          <a href="https://www.linkedin.com/in/aryan-mishra-39739035a" target="_blank" rel="noreferrer">LinkedIn</a><a href="https://x.com/_akm_18_" target="_blank" rel="noreferrer">X</a>
        </div>
      </div></Panel>
    </div>
  </Page>;
}
