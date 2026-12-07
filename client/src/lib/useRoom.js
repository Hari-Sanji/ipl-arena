import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_BASE, getToken } from './api.js';
import { sound } from './sound.js';

// Connects to a room over Socket.IO, keeps the latest server state, measures the
// clock difference with the server, and reconnects automatically if the network drops.
export function useRoom(code) {
  const [state, setState] = useState(null);
  const [connection, setConnection] = useState('connecting');
  const [error, setError] = useState(null);
  const [flash, setFlash] = useState(null); // last bid flash for animations
  const [deleted, setDeleted] = useState(false);
  const socketRef = useRef(null);
  const offsetRef = useRef(0);

  useEffect(() => {
    const socket = io(API_BASE || undefined, {
      auth: { token: getToken() },
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    const sync = async () => {
      // Take the quickest of a few round trips to estimate the server clock offset.
      let best = null;
      for (let i = 0; i < 4; i++) {
        const t0 = Date.now();
        const res = await new Promise((r) => socket.timeout(3000).emit('time:sync', {}, (err, d) => r(err ? null : d)));
        if (!res) continue;
        const rtt = Date.now() - t0;
        if (!best || rtt < best.rtt) best = { rtt, offset: res.serverTime + rtt / 2 - Date.now() };
      }
      if (best) offsetRef.current = best.offset;
    };

    socket.on('connect', async () => {
      setConnection('online');
      socket.emit('room:join', { code }, (res) => {
        if (res?.ok) {
          setState(res.state);
          setError(null);
        } else setError(res?.error || 'Could not join the room.');
      });
      sync();
    });
    socket.on('disconnect', () => setConnection('reconnecting'));
    socket.io.on('reconnect_attempt', () => setConnection('reconnecting'));
    socket.on('connect_error', (e) => {
      setConnection('reconnecting');
      if (e.message === 'unauthorized') setError('Your login has expired. Log in again.');
    });
    socket.on('room:state', (s) => setState(s));
    socket.on('room:deleted', () => setDeleted(true));
    socket.on('bid:accepted', (b) => {
      sound.bid();
      setFlash({ ...b, key: `${b.team}-${b.amount}-${b.serverTime}` });
    });
    socket.on('lot:closed', () => sound.buzzer());
    socket.on('sound', ({ kind }) => {
      if (kind === 'sold') sound.hammer();
      else if (kind === 'unsold') sound.unsold();
      else if (kind === 'start') sound.start();
      else if (kind === 'complete') sound.complete();
    });
    const resync = setInterval(sync, 30000);
    return () => {
      clearInterval(resync);
      socket.close();
    };
  }, [code]);

  const send = useCallback(
    (event, payload) =>
      new Promise((resolve) => {
        const s = socketRef.current;
        if (!s || !s.connected) return resolve({ ok: false, error: 'You are offline. Reconnecting…' });
        s.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { ok: false, error: 'The server did not respond. Try again.' } : res));
      }),
    [],
  );

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  return { state, connection, error, flash, deleted, send, serverNow };
}
