import { useReducedMotion } from 'framer-motion';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Activity, Point } from '../types';
import { percent } from './ui';

export const COLORS = { grid: '#263d31', tick: '#91a89b', green: '#84bf55', lime: '#aacc00', yellow: '#dddf00' };
export const tooltip = { background: '#142D22', border: '1px solid #345144', borderRadius: 6, color: '#f2f5f3', fontSize: 12 };
export const axis = { fill: COLORS.tick, fontSize: 11 };

export function ActivityChart({ data }: { data: Activity[] }) {
  const reduce = useReducedMotion();
  return <div className="chart activity-chart" role="img" aria-label="Scored and flagged transactions over time">
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 12, right: 14, left: -22, bottom: 0 }}>
        <defs><linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#55A630" stopOpacity={.26} /><stop offset="100%" stopColor="#55A630" stopOpacity={.01} />
        </linearGradient></defs>
        <CartesianGrid stroke={COLORS.grid} vertical={false} strokeDasharray="3 4" />
        <XAxis dataKey="time" tick={axis} tickLine={false} axisLine={false} tickMargin={10} minTickGap={25}
          tickFormatter={value => value.includes('T') ? new Date(value).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) : value} />
        <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={48} />
        <Tooltip contentStyle={tooltip} labelStyle={{ color: '#F2F5F3' }} />
        <Area type="monotone" dataKey="scored" name="Scored" fill="url(#activity-fill)" stroke={COLORS.green} strokeWidth={2.1} isAnimationActive={!reduce} animationDuration={270} />
        <Area type="monotone" dataKey="flagged" name="Flagged" fillOpacity={0} stroke={COLORS.yellow} strokeWidth={1.5} isAnimationActive={!reduce} animationDuration={270} />
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}

export function CurveChart({ series, xLabel, yLabel, domain = [0, 1] }: {
  series: { name: string; points: Point[]; color: string }[]; xLabel: string; yLabel: string; domain?: [number, number];
}) {
  const reduced = useReducedMotion();
  return <figure className="curve-figure"><div className="curve-label">{yLabel}</div><div className="chart curve-chart">
    <ResponsiveContainer width="100%" height="100%">
      <LineChart margin={{ top: 10, right: 16, left: -17, bottom: 8 }}>
        <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 4" />
        <XAxis type="number" dataKey="x" domain={domain} tickFormatter={v => percent(v, 0)} tick={axis} axisLine={false} tickLine={false} />
        <YAxis type="number" domain={domain} tickFormatter={v => percent(v, 0)} tick={axis} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltip} labelFormatter={v => `${xLabel} ${percent(Number(v), 1)}`} formatter={v => percent(Number(v))} />
        {series.map(line => <Line key={line.name} data={line.points} dataKey="y" name={line.name} stroke={line.color}
          strokeWidth={2} dot={false} isAnimationActive={!reduced} animationDuration={260} />)}
      </LineChart>
    </ResponsiveContainer>
  </div><figcaption>{xLabel}</figcaption></figure>;
}
