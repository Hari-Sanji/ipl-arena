import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useRoom } from '../lib/useRoom.js';
import { useSession } from '../lib/session.jsx';
import { api } from '../lib/api.js';
import TopBar from '../components/TopBar.jsx';
import { Spinner, Toast } from '../components/ui.jsx';
import { SoundButton } from '../components/SoundControls.jsx';
import Lobby from '../components/Lobby.jsx';
import AuctionStage from '../components/AuctionStage.jsx';
import ResultsView from '../components/ResultsView.jsx';

function ConnectionPill({ connection }) {
  if (connection === 'online') return null;
  return (
    <span className="rounded bg-alarm/15 px-2 py-1 text-xs font-semibold text-alarm" role="status">
      Connection lost. Reconnecting…
    </span>
  );
}

function FullscreenButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  if (!document.documentElement.requestFullscreen) return null;
  return (
    <button
      className="hidden rounded border border-line px-3 py-1.5 text-sm text-haze hover:text-chalk sm:inline-block"
      onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
    >
      {full ? 'Exit full screen' : 'Full screen'}
    </button>
  );
}

export default function RoomPage() {
  const { code } = useParams();
  const { user, players, isAdmin } = useSession();
  const room = useRoom(code.toUpperCase());
  const { state, connection, error, deleted } = room;
  const [toast, setToast] = useState('');
  const [history, setHistory] = useState(null);

  const me = useMemo(() => (state && !isAdmin ? state.participants[user.id] : null), [state, user, isAdmin]);

  useEffect(() => {
    if (state?.status === 'completed' && !history) {
      api(`/rooms/${state.code}/results`)
        .then((d) => setHistory(d.history))
        .catch((e) => setToast(e.message));
    }
  }, [state?.status, state?.code, history]);

  const act = async (event, payload) => {
    const res = await room.send(event, payload);
    if (!res.ok) setToast(res.error);
    return res;
  };

  if (deleted)
    return (
      <Centered>
        <p className="font-display text-4xl">The auctioneer closed this room.</p>
        <Link to="/" className="mt-4 inline-block text-lilac underline">
          Back to the home page
        </Link>
      </Centered>
    );
  if (error && !state)
    return (
      <Centered>
        <p className="font-display text-4xl">{error}</p>
        <Link to={isAdmin ? '/admin' : '/'} className="mt-4 inline-block text-lilac underline">
          Go back
        </Link>
      </Centered>
    );
  if (!state || !players) return <Spinner label="Joining the room" />;

  return (
    <div className="min-h-screen">
      <TopBar>
        <ConnectionPill connection={connection} />
        <span className="hidden font-display text-xl text-haze md:inline">{state.name}</span>
        <span className="num rounded bg-panel px-2 pt-1 text-xl tracking-widest text-gold">{state.code}</span>
        {isAdmin && (
          <Link to="/admin" className="rounded border border-gold/60 px-3 py-1.5 text-sm text-gold">
            Dashboard
          </Link>
        )}
        <FullscreenButton />
        <SoundButton ambience={state.status === 'live'} />
      </TopBar>

      {state.status === 'lobby' && <Lobby state={state} me={me} isAdmin={isAdmin} act={act} />}
      {state.status === 'live' && <AuctionStage room={room} state={state} me={me} isAdmin={isAdmin} act={act} />}
      {state.status === 'completed' &&
        (history ? (
          <ResultsView history={history} downloadPath={`/rooms/${state.code}/export.xlsx`} />
        ) : (
          <Spinner label="Crunching the squad rankings" />
        ))}
      <Toast message={toast} onDone={() => setToast('')} />
    </div>
  );
}

function Centered({ children }) {
  return <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">{children}</div>;
}
