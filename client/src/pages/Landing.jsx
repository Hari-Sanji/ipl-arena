import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useSession } from '../lib/session.jsx';
import { api } from '../lib/api.js';
import { Button, TeamBadge, Wordmark } from '../components/ui.jsx';

export default function Landing() {
  const { user, meta } = useSession();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function join(e) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length !== 6) return setError('Room codes have 6 letters and numbers.');
    if (!user) return nav(`/login?next=${encodeURIComponent(`/room/${c}`)}`);
    setBusy(true);
    try {
      await api(`/rooms/${c}`);
      nav(`/room/${c}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Wordmark />
        <nav className="flex items-center gap-4 text-sm">
          {user ? (
            user.role === 'admin' ? (
              <Link to="/admin" className="font-semibold text-gold">
                Admin dashboard
              </Link>
            ) : (
              <span className="text-haze">Logged in as {user.name}</span>
            )
          ) : (
            <>
              <Link to="/login" className="text-haze hover:text-chalk">
                Log in
              </Link>
              <Link to="/register" className="rounded bg-gold px-3 py-1.5 font-semibold text-night">
                Create account
              </Link>
            </>
          )}
        </nav>
      </header>

      <main className="relative mx-auto grid max-w-6xl gap-12 px-5 pb-16 pt-8 lg:grid-cols-[1.25fr_1fr] lg:pt-16">
        <section>
          <h1 className="space-y-2" aria-label="Bid. Build. Dominate.">
            {['BID', 'BUILD', 'DOMINATE'].map((word, row) => (
              <span key={word} className="flex gap-1" aria-hidden>
                {word.split('').map((ch, i) => (
                  <motion.span
                    key={i}
                    initial={{ rotateX: -90, opacity: 0 }}
                    animate={{ rotateX: 0, opacity: 1 }}
                    transition={{ delay: 0.15 + row * 0.35 + i * 0.05, duration: 0.3, ease: 'easeOut' }}
                    className={`plate h-[clamp(3.4rem,7.5vw,5.6rem)] w-[clamp(2.4rem,5.2vw,3.9rem)] [transform-origin:top] ${row === 2 ? 'text-gold' : 'text-chalk'}`}
                  >
                    <span className="num text-[clamp(2.8rem,6.4vw,4.8rem)] font-black leading-none" style={{ marginTop: '0.1em' }}>
                      {ch}
                    </span>
                  </motion.span>
                ))}
              </span>
            ))}
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-haze">
            Run a real IPL player auction with your friends. Each of you owns one franchise, the clock resets on every bid, and when the hammer
            falls the squads are ranked on how those players actually performed over the last three IPL seasons.
          </p>
          <div className="mt-8 flex flex-wrap gap-2" aria-label="The ten franchises">
            {(meta?.teams || []).map((t, i) => (
              <motion.span key={t.code} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5 + i * 0.05 }}>
                <TeamBadge code={t.code} size={44} />
              </motion.span>
            ))}
          </div>
        </section>

        <section className="self-start">
          <form onSubmit={join} className="panel neon-edge p-6">
            <h2 className="font-display text-4xl font-extrabold leading-none">Join an auction room</h2>
            <p className="mt-2 text-sm text-haze">Ask your auctioneer for the 6-character room code.</p>
            <input
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                setError('');
              }}
              placeholder="ABC123"
              aria-label="Room code"
              className="num mt-5 w-full rounded border border-line bg-night px-4 pb-1 pt-3 text-center text-5xl tracking-[0.3em] text-gold placeholder:text-haze/30 focus:border-gold focus:outline-none"
            />
            {error && <p className="mt-2 text-sm text-alarm">{error}</p>}
            <Button variant="gold" size="lg" className="mt-4 w-full" disabled={busy}>
              {user ? 'Join room' : 'Log in and join'}
            </Button>
            {!user && (
              <p className="mt-4 text-center text-sm text-haze">
                New here?{' '}
                <Link to="/register" className="text-lilac underline">
                  Create a free account
                </Link>
              </p>
            )}
          </form>

          <ol className="mt-6 space-y-3 text-sm text-haze">
            <li className="flex gap-3">
              <span className="num w-6 text-2xl leading-5 text-gold">1</span>The auctioneer creates a room and shares the code.
            </li>
            <li className="flex gap-3">
              <span className="num w-6 text-2xl leading-5 text-gold">2</span>Everyone joins and picks a franchise. One owner per team.
            </li>
            <li className="flex gap-3">
              <span className="num w-6 text-2xl leading-5 text-gold">3</span>Players come up set by set. Outbid your friends before the clock hits zero.
            </li>
          </ol>
          <p className="mt-6 text-xs text-haze/70">
            Player statistics are calculated from Cricsheet ball-by-ball IPL data
            {meta?.dataset?.dataThrough ? ` up to ${meta.dataset.dataThrough}` : ''}.{' '}
            <Link to="/admin/login" className="underline">
              Auctioneer login
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
