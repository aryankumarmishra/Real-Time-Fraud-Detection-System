import { useState } from 'react';
import { Bell, ChevronLeft, ChevronRight, CirclePause, Play, RotateCcw, Search, X } from 'lucide-react';
import { useReplay } from '../hooks/useReplay';
import { useHistory } from '../hooks/api';
import { Empty, ErrorMessage, number, Page, Panel, Skeleton, Spinner, TransactionsTable } from '../components/ui';
import { TransactionDrawer } from '../components/Explanation';
import type { Transaction } from '../types';

const PAGE_SIZE = 16;

export default function Transactions() {
  const {stream, connection, latest, notice, command, clearNotice} = useReplay();
  const [speed, setSpeed] = useState(2);
  const [risk, setRisk] = useState('');
  const [source, setSource] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [row, setRow] = useState<Transaction | null>(null);
  const query = useHistory({limit: PAGE_SIZE, offset: PAGE_SIZE * page, ...(risk && {risk}), ...(source && {source}), ...(search.trim() && {q: search.trim()})}, 7000);
  const total = query.data?.total ?? 0;
  const rows = query.data?.items ?? [];
  const currentRows = latest && !page && !risk && !search && (!source || source === 'replay') && !rows.some(x => x.id === latest.id) ? [latest, ...rows].slice(0, PAGE_SIZE) : rows;
  const action = (value: 'start' | 'pause' | 'reset') => command.mutate({action: value, speed});

  return <Page title="Live transactions" description="Inspect a replay of held-out benchmark transactions and recent scoring activity.">
    <Panel title="Historical replay" detail="Your replay session starts paused. Controls apply to this session." className="replay-panel"
      action={<span className="connection"><span className={`status-dot ${connection ? 'ok' : ''}`} />{connection ? 'Socket connected' : 'Socket idle'}</span>}>
      <div className="replay-controls">
        <button className="btn primary" disabled={command.isPending || Boolean(stream && stream.cursor >= stream.length)} onClick={() => action(stream?.running ? 'pause' : 'start')}>
          {command.isPending ? <Spinner /> : stream?.running ? <CirclePause size={16} /> : <Play size={15} fill="currentColor" />}
          {stream?.running ? 'Pause replay' : stream?.cursor ? 'Resume replay' : 'Start replay'}
        </button>
        <button className="btn secondary" disabled={command.isPending || !stream} onClick={() => action('reset')}><RotateCcw size={15}/> Reset</button>
        <label className="control-label">Speed <select aria-label="Replay speed" value={speed} onChange={event => {
          const value = Number(event.target.value);
          setSpeed(value);
          if (stream?.running) command.mutate({action: 'start', speed: value});
        }}>{[.5, 1, 2, 5, 10, 20].map(v => <option key={v} value={v}>{v} tx/s</option>)}</select></label>
        <span className="mono muted replay-progress">{stream ? `${number(stream.cursor)} / ${number(stream.length)} scored` : 'Ready to replay'}</span>
      </div>
      {stream && <progress className="replay-meter" value={stream.cursor} max={stream.length} aria-label="Replay progress" />}
      {command.error && <ErrorMessage error={command.error} />}
    </Panel>
    {notice && <div className="notice alert" role="status"><Bell size={16}/><span>{notice}</span><button className="icon-button" aria-label="Dismiss alert" onClick={clearNotice}><X size={15}/></button></div>}
    <Panel title="Transaction ledger" detail="Each row is a recorded model inference." className="table-panel"
      action={<span className="mono muted small">{number(total)} events</span>}>
      <div className="table-controls">
        <label className="search"><Search size={15}/><input aria-label="Search transaction IDs" placeholder="Search transaction ID" maxLength={40} value={search} onChange={e => {setSearch(e.target.value); setPage(0);}} /></label>
        <label className="control-label"><span className="sr-only">Risk</span><select value={risk} onChange={e => {setRisk(e.target.value); setPage(0);}}>
          <option value="">All risk levels</option>{['Low risk', 'Requires review', 'High risk', 'Flagged'].map(x => <option key={x}>{x}</option>)}
        </select></label>
        <label className="control-label"><span className="sr-only">Source</span><select value={source} onChange={e => {setSource(e.target.value); setPage(0);}}>
          <option value="">All sources</option><option value="replay">Historical replay</option><option value="manual">Analyzer</option><option value="batch">Batch CSV</option>
        </select></label>
      </div>
      {query.isLoading ? <Skeleton height={285} /> : query.error ? <ErrorMessage error={query.error} /> : currentRows.length ?
        <TransactionsTable rows={currentRows} onSelect={setRow} latest={latest?.id} /> : <Empty>No matching transactions.</Empty>}
      <div className="pagination"><span>{total ? `${number(page * PAGE_SIZE + 1)}–${number(Math.min((page + 1) * PAGE_SIZE, total))} of ${number(total)}` : '0 results'}</span>
        <div><button className="icon-button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(x => x - 1)}><ChevronLeft size={18}/></button>
          <button className="icon-button" aria-label="Next page" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage(x => x + 1)}><ChevronRight size={18}/></button></div>
      </div>
    </Panel>
    {row && <TransactionDrawer row={row} close={() => setRow(null)} />}
  </Page>;
}
