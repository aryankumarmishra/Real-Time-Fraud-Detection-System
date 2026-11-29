import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { Replay, ReplaySession, StreamMessage, Transaction } from '../types';
import { post } from './api';

export function useReplay() {
  const client = useQueryClient();
  const sessionRef = useRef<ReplaySession | null>(null);
  const [session, setSession] = useState<ReplaySession | null>(null);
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
    function connect(current: ReplaySession) {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/transactions`,
        ['fraudlens', current.id, current.token]);
      socket.onopen = () => setConnection(true);
      socket.onclose = () => {
        setConnection(false);
        if (!closed) retry = setTimeout(() => connect(current), 2500);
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
        setSession(current);
      }
      const current = sessionRef.current;
      return post<Replay>(`/api/stream/${action}`, { speed },
        { 'X-Replay-ID': current.id, 'X-Replay-Token': current.token });
    },
    onSuccess: setStream,
  });
  return { stream, connection, latest, notice, command, clearNotice: () => setNotice('') };
}
