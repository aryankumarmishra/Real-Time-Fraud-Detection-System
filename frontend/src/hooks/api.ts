import { useQuery } from '@tanstack/react-query';
import type { Active, Candidate, Dataset, Evaluation, ExperimentHistory, Features, Metrics, Transaction } from '../types';

type ApiError = { error?: { message?: string; fields?: { field: string; message: string }[] } };

export class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T>(route: string, init?: RequestInit): Promise<T> {
  const response = await fetch(route, init);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = (result as ApiError).error;
    const fields = details?.fields?.slice(0, 4).map(x => `${x.field.replace(/^body\.?/, '')}: ${x.message}`);
    throw new RequestError(fields?.length ? fields.join(' · ') : details?.message || `Request failed (${response.status})`, response.status);
  }
  return result as T;
}

export function post<T>(route: string, data: unknown, headers?: Record<string, string>) {
  return api<T>(route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
}

export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => api<{status: string; model_version: string}>('/api/health'), refetchInterval: 20000 });
export const useActive = () => useQuery({ queryKey: ['active'], queryFn: () => api<Active>('/api/models/active') });
export const useEvaluation = () => useQuery({ queryKey: ['evaluation'], queryFn: () => api<Evaluation>('/api/evaluation') });
export const useModels = () => useQuery({ queryKey: ['models'], queryFn: () => api<{items: Candidate[]}>('/api/models') });
export const useMetrics = () => useQuery({ queryKey: ['metrics'], queryFn: () => api<Metrics>('/api/metrics'), refetchInterval: 5000 });
export const useDataset = () => useQuery({ queryKey: ['dataset'], queryFn: () => api<Dataset>('/api/dataset/insights') });
export const useExperiments = () => useQuery({ queryKey: ['experiments'], queryFn: () => api<ExperimentHistory>('/api/experiments') });
export const useExamples = () => useQuery({ queryKey: ['examples'], queryFn: () => api<{name: string; index: number; features: Features}[]>('/api/dataset/examples') });
export const useHistory = (params: Record<string, string | number>, frequency: number | false = false) =>
  useQuery({ queryKey: ['transactions', params], queryFn: () => api<{items: Transaction[]; total: number}>(`/api/transactions?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`), refetchInterval: frequency });
