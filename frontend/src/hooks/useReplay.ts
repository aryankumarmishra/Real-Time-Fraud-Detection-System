import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { Replay, ReplaySession, StreamMessage, Transaction } from '../types';
import { post, RequestError } from './api';

const STORAGE_KEY = 'fraudlens-replay-session';

function savedSession(): ReplaySession | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof value === 'object' && value && 'id' in value && 'token' in value
        && typeof value.id === 'string' && typeof value.token === 'string') return value as ReplaySession;
  } catch { /* A disabled browser storage policy leaves replay available for this view. */ }
  return null;
}

function saveSession(session: ReplaySession | null) {
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* Replay still works within the current view. */ }
}

export function useReplay() {
  const client = useQueryClient();
  const [session, setSession] = useState(savedSession);
  const sessionRef = useRef(session);
  const [stream, setStream] = useState<Replay | null>(null);
  const [connection, setConnection] = useState(false);
  const [latest, setLatest] = useState<Transaction | null>(null);
  const [notice, setNotice] = useState('');
  const refreshed = useRef(0);
  useEffect(() => {
    if (!session) return;
    let retry: ReturnType<typeof setTimeout>;
    let socket: WebSocket;
    let closed = false;
    let failures = 0;
    function connect(current: ReplaySession) {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/transactions`,
        ['fraudlens', current.id, current.token]);
      socket.onopen = () => { failures = 0; setConnection(true); };
      socket.onclose = () => {
        setConnection(false);
        if (!closed && ++failures <= 5) retry = setTimeout(() => connect(current), 2500);
      };
      socket.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as StreamMessage;
        if (message.type === 'stream' || message.type === 'prediction') setStream(message.stream);
        if (message.type === 'prediction') {
          if (message.item.risk !== 'Low risk') setNotice(`${message.item.risk} · ${message.item.id}`);
          setLatest(message.item);
        }
        if (message.type === 'error') setNotice(message.message ?? 'Replay interrupted.');
        if (message.type === 'backpressure' || (message.type === 'prediction' && Date.now() - refreshed.current > 1000)) {
          refreshed.current = Date.now();
          void client.invalidateQueries({ queryKey: ['transactions'] });
          void client.invalidateQueries({ queryKey: ['metrics'] });
        }
      };
    }
    connect(session);
    return () => { closed = true; clearTimeout(retry); socket.close(); };
  }, [session, client]);
  const command = useMutation({
    mutationFn: async ({ action, speed }: { action: 'start' | 'pause' | 'reset'; speed: number }) => {
      if (!sessionRef.current) {
        const current = await post<ReplaySession>('/api/stream/session', {});
        sessionRef.current = current;
        saveSession(current);
        setSession(current);
      }
      const current = sessionRef.current;
      return post<Replay>(`/api/stream/${action}`, { speed },
        { 'X-Replay-ID': current.id, 'X-Replay-Token': current.token });
    },
    onSuccess: setStream,
    onError: error => {
      if (error instanceof RequestError && error.status === 401) {
        sessionRef.current = null;
        saveSession(null);
        setSession(null);
        setStream(null);
        setNotice('Replay session expired. Start a new replay.');
      }
    },
  });
  return { stream, connection, latest, notice, command, clearNotice: () => setNotice('') };
}
