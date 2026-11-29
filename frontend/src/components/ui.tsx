import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, AlertTriangle, ArrowUpRight, Check, Circle, Info, LoaderCircle, X } from 'lucide-react';
import type { Risk, Transaction } from '../types';

export const number = (value: number, digits = 0) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
export const percent = (value: number | null | undefined, digits = 1) => value == null ? '—' : `${(value * 100).toFixed(digits)}%`;
export const amount = (value: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(value);
export const time = (value: string) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
export const riskTone = (risk: Risk) => risk === 'High risk' ? 'high' : risk === 'Requires review' ? 'review' : 'low';

export function ShieldLogo({ size = 34 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
    <path d="M18 2.5 32 8.5v9C32 24 26.5 30.2 18 34 9.5 30.2 4 24 4 17.5v-9L18 2.5Z" fill="#80B918" />
    <path d="M18 7.5 27 11.3v6.4c0 4.4-3.7 8.6-9 11.5-5.3-2.9-9-7.1-9-11.5v-6.4l9-3.8Z" fill="#13271A"/>
    <path d="M12 18h3.3l2-4.2 2.4 8.2 2-4h2.5" stroke="#DDDF00" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

export function Badge({ risk }: { risk: Risk }) {
  const Icon = risk === 'High risk' ? AlertTriangle : risk === 'Requires review' ? Circle : Check;
  return <span className={`risk-badge ${riskTone(risk)}`}><Icon size={12} aria-hidden />{risk}</span>;
}

export function Page({ title, description, eyebrow, action, children }: {
  title: string; description: string; eyebrow?: string; action?: ReactNode; children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return <motion.main className="content" id="main" initial={reduced ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .22 }}>
    <header className="page-head">
      <div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>
      {action && <div className="page-actions">{action}</div>}
    </header>
    {children}
  </motion.main>;
}

export function Panel({ title, detail, action, children, className = '' }: {
  title?: string; detail?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={`panel ${className}`}>
    {(title || action) && <header className="panel-head"><div>{title && <h2>{title}</h2>}{detail && <p>{detail}</p>}</div>{action}</header>}
    {children}
  </section>;
}

export function ErrorMessage({ error }: { error: unknown }) {
  return <div className="notice error" role="alert"><AlertCircle size={16} /><span>{error instanceof Error ? error.message : String(error || 'Something went wrong.')}</span></div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><Info size={19} /><span>{children}</span></div>;
}

export function Skeleton({ height = 220 }: { height?: number }) {
  return <div className="skeleton" style={{ minHeight: height }} role="status" aria-label="Loading data" />;
}

export function Spinner() { return <LoaderCircle size={16} className="spin" aria-hidden />; }

export function Count({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const last = useRef(value);
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    const previous = last.current;
    last.current = value;
    let handle = 0;
    const start = performance.now();
    function frame(now: number) {
      const progress = reduced || document.hidden ? 1 : Math.min((now - start) / 220, 1);
      setDisplay(Math.round(previous + (value - previous) * progress));
      if (progress < 1) handle = requestAnimationFrame(frame);
    }
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  }, [value, reduced]);
  return <>{number(display)}</>;
}

export function TransactionsTable({ rows, onSelect, latest }: {
  rows: Transaction[]; onSelect: (row: Transaction) => void; latest?: string;
}) {
  return <div className="table-scroll"><table className="data-table">
    <thead><tr><th>Transaction ID</th><th>Amount</th><th>Scored at</th><th>Fraud score</th><th>Risk level</th><th>Status</th><th><span className="sr-only">Details</span></th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id} className={row.id === latest ? `new-row ${riskTone(row.risk)}` : ''}>
      <td><button className="text-button mono id" onClick={() => onSelect(row)}>{row.id}</button></td>
      <td className="mono">{amount(row.amount)}</td><td className="muted mono">{time(row.predicted_at)}</td>
      <td><span className="score-cell"><span className="score-track"><i className={riskTone(row.risk)} style={{ width: percent(row.probability, 3) }} /></span><span className="mono">{percent(row.probability, 2)}</span></span></td>
      <td><Badge risk={row.risk} /></td><td className="muted">{row.status}</td>
      <td><button className="icon-button row-link" aria-label={`View ${row.id}`} onClick={() => onSelect(row)}><ArrowUpRight size={15} /></button></td>
    </tr>)}</tbody>
  </table></div>;
}

export function Drawer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="drawer" onCancel={close} aria-labelledby="drawer-title"
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <motion.div className="drawer-inner" initial={{ x: 25, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: .2 }}>
      <header className="panel-head"><h2 id="drawer-title">{title}</h2><button className="icon-button" aria-label="Close details" onClick={close}><X size={20} /></button></header>
      <div className="drawer-body">{children}</div>
    </motion.div>
  </dialog>;
}
