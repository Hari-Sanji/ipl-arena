import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { useSession } from '../lib/session.jsx';
import { money, moneyParts, na } from '../lib/format.js';
import { sound } from '../lib/sound.js';
import { Dot, PlayerAvatar, RolePill, TeamBadge } from './ui.jsx';
import PlayerProfile, { seasonLine } from './PlayerProfile.jsx';
import Chat from './Chat.jsx';
import AdminConsole from './AdminConsole.jsx';

// ---------- server-synchronised countdown ----------
function useCountdown(lot, paused, serverNow, total) {
  const [ms, setMs] = useState(0);
  const lastWhole = useRef(null);
  const lastHalf = useRef(null);
  useEffect(() => {
    lastWhole.current = null;
    if (!lot || lot.phase !== 'bidding') {
      setMs(0);
      return;
    }
    if (paused) {
      setMs(lot.remainingMs ?? total * 1000);
      return;
    }
    let raf;
    const loop = () => {
      const left = Math.max(0, lot.endsAt - serverNow());
      setMs(left);
      const whole = Math.ceil(left / 1000);
      if (whole !== lastWhole.current) {
        if (lastWhole.current !== null && whole > 0) {
          if (whole <= 3) sound.countdown(whole);
          else if (whole <= 5) sound.tick();
        }
        lastWhole.current = whole;
      }
      // Extra half-second ticks in the final three seconds for urgency.
      const half = Math.ceil(left / 500);
      if (left <= 3000 && left > 0 && half !== lastHalf.current && half % 2 === 1) sound.tick();
      lastHalf.current = half;
      if (left > 0) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [lot?.endsAt, lot?.phase, lot?.remainingMs, paused, serverNow, total, lot]);
  return ms;
}

function CountdownRing({ ms, total, phase, paused }) {
  const frac = total ? Math.min(1, ms / (total * 1000)) : 0;
  const secs = Math.ceil(ms / 1000);
  const urgent = phase === 'bidding' && !paused && ms <= 3000;
  const color = phase !== 'bidding' ? '#9AA2D6' : urgent ? '#FF3B5C' : frac > 0.5 ? '#B48CFF' : '#F5B82E';
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div className={`relative h-36 w-36 shrink-0 ${urgent ? 'animate-pulse' : ''}`} role="timer" aria-live="off" aria-label={`${secs} seconds left`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={R} fill="none" stroke="#28336E" strokeWidth="9" />
        <circle
          cx="60"
          cy="60"
          r={R}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          style={{ filter: `drop-shadow(0 0 8px ${color})`, transition: 'stroke 200ms' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-6xl leading-none" style={{ color }}>
          {phase === 'bidding' ? secs : 0}
        </span>
        <span className="text-xs text-haze">{paused ? 'paused' : phase === 'bidding' ? 'seconds' : 'closed'}</span>
      </div>
    </div>
  );
}

// ---------- the stage ----------
export default function AuctionStage({ room, state, me, isAdmin, act }) {
  const { players, meta } = useSession();
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState('bids');
  const lot = state.lot;
  const player = lot ? players.get(lot.playerId) : null;
  const total = state.config.timerSeconds;
  const ms = useCountdown(lot, state.paused, room.serverNow, total);
  const myTeam = me?.teamCode ? state.teams[me.teamCode] : null;

  const pool = useMemo(() => state.pool.map(([id, setId, status, soldTo, price]) => ({ id, setId, status, soldTo, price })), [state.pool]);
  const setName = (id) => (id === 'final' ? 'Final round' : meta?.sets?.find((s) => s.id === id)?.name || id);

  // reveal sound when a new player walks out
  const prevPlayer = useRef(lot?.playerId);
  useEffect(() => {
    if (lot?.playerId && lot.playerId !== prevPlayer.current) sound.reveal();
    prevPlayer.current = lot?.playerId;
  }, [lot?.playerId]);

  return (
    <main className="mx-auto max-w-[1600px] px-3 pb-24 pt-4 lg:px-4">
      <div className="grid gap-4 lg:grid-cols-[290px_1fr_310px]">
        {/* LEFT: bids, chat, activity */}
        <aside className="order-3 lg:order-1">
          <div className="panel flex h-full max-h-[calc(100vh-240px)] min-h-[320px] flex-col p-3">
            <div className="mb-3 flex gap-1 rounded bg-night/60 p-1 text-sm" role="tablist">
              {[
                ['bids', 'Live bids'],
                ['chat', `Chat${state.chat.length ? ` (${state.chat.length})` : ''}`],
                ['events', 'Activity'],
              ].map(([id, label]) => (
                <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 rounded px-2 py-1 ${tab === id ? 'bg-panel text-chalk' : 'text-haze'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {tab === 'bids' && <BidFeed lot={lot} state={state} players={players} />}
              {tab === 'chat' && <Chat chat={state.chat} act={act} />}
              {tab === 'events' && <Activity events={state.events} />}
            </div>
          </div>
        </aside>

        {/* CENTER: the stage */}
        <section className="order-1 lg:order-2">
          <div className="panel neon-edge relative min-h-[520px] overflow-clip p-4 sm:p-6">
            <div className="floodlights" aria-hidden />
            <div className="relative">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="slant bg-volt px-5 pb-0.5 pt-1.5 font-display text-xl leading-none">
                  {state.currentSet ? setName(state.currentSet) : 'Between sets'}
                </span>
                {state.currentSet && (
                  <span className="text-sm text-haze">{pool.filter((p) => p.setId === state.currentSet && p.status === 'pending').length} players left in this set</span>
                )}
                {state.paused && <span className="rounded bg-alarm px-2 pt-0.5 font-display text-lg text-white">PAUSED</span>}
              </div>

              <AnimatePresence mode="wait">
                {player ? (
                  <motion.div
                    key={player.id}
                    initial={{ opacity: 0, y: 30, filter: 'blur(12px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, x: -40, filter: 'blur(6px)' }}
                    transition={{ duration: 0.55, ease: 'easeOut' }}
                    className="mt-5 grid items-center gap-6 md:grid-cols-[auto_1fr]"
                  >
                    <div className="relative mx-auto">
                      <div className="absolute -inset-x-10 -top-24 h-64 bg-[radial-gradient(ellipse_at_top,rgba(255,240,200,.28),transparent_65%)]" aria-hidden />
                      <PlayerAvatar player={player} size={168} />
                    </div>
                    <div className="min-w-0 text-center md:text-left">
                      <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
                        <RolePill roleCode={player.roleCode}>{player.role}</RolePill>
                        <span className="text-sm text-haze">{player.category}</span>
                      </div>
                      <h1 className="mt-1 font-display text-[clamp(3rem,6vw,5.2rem)] font-semibold leading-[0.85]">{player.name}</h1>
                      <p className="mt-2 text-sm text-haze">
                        {player.nationality}, age {na(player.age)}. {na(player.battingStyle)}. {na(player.bowlingStyle)}.
                      </p>
                      {seasonLine(player) && (
                        <p className="mt-1 text-sm">
                          <span className="text-gold">IPL {seasonLine(player).year}:</span> {seasonLine(player).text}
                        </p>
                      )}
                      <button className="mt-2 text-sm text-lilac underline underline-offset-4" onClick={() => setProfile(player)}>
                        Full profile and three-season stats
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-16 text-center">
                    <p className="font-display text-5xl text-haze">{state.currentSet ? 'Next player coming up' : 'Waiting for the next set'}</p>
                    <p className="mt-2 text-sm text-haze">The auctioneer brings each player to the stage.</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {lot && (
                <div className="mt-6 flex flex-col items-center gap-5 border-t border-line/60 pt-5 sm:flex-row sm:justify-between">
                  <BidDisplay lot={lot} />
                  <CountdownRing ms={ms} total={state.paused && lot.remainingMs ? total : total} phase={lot.phase} paused={state.paused} />
                </div>
              )}

              {!isAdmin && <BidButton state={state} myTeam={myTeam} player={player} act={act} ms={ms} />}
              {lot?.phase === 'closed' && !isAdmin && (
                <p className="mt-4 text-center font-display text-2xl text-gold">Bidding closed. Waiting for the auctioneer’s decision.</p>
              )}
            </div>
            <ResultOverlay last={state.lastResult} players={players} soldCount={pool.filter((p) => p.status === 'sold').length} />
          </div>

          {isAdmin && <AdminConsole state={state} pool={pool} act={act} setName={setName} onProfile={setProfile} />}
        </section>

        {/* RIGHT: teams */}
        <aside className="order-2 lg:order-3">
          <TeamsRail state={state} me={me} />
        </aside>
      </div>

      <PurseStrip state={state} pool={pool} setName={setName} />
      <Ticker events={state.events} />
      <PlayerProfile player={profile} onClose={() => setProfile(null)} />
    </main>
  );
}

function BidDisplay({ lot }) {
  const amount = lot.leader ? lot.currentBid : lot.basePrice;
  const { value, unit } = moneyParts(amount);
  return (
    <div className="text-center sm:text-left">
      <p className="text-sm text-haze">{lot.leader ? 'Current bid' : 'Base price'}</p>
      <div className="flex items-end justify-center gap-3 sm:justify-start">
        <AnimatePresence mode="popLayout">
          <motion.span
            key={amount + (lot.leader || '')}
            initial={{ scale: 1.35, color: '#FFFFFF', opacity: 0 }}
            animate={{ scale: 1, color: lot.leader ? '#F5B82E' : '#EEF0FF', opacity: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="num text-[clamp(4.5rem,9vw,7.5rem)] leading-[0.8]"
          >
            ₹{value}
          </motion.span>
        </AnimatePresence>
        <span className="num pb-2 text-4xl text-haze">{unit}</span>
      </div>
      <div className="mt-2 flex h-9 items-center justify-center gap-2 sm:justify-start">
        {lot.leader ? (
          <>
            <TeamBadge code={lot.leader} size={34} ring />
            <span className="font-semibold">{lot.bids.at(-1)?.by} leads</span>
          </>
        ) : (
          <span className="text-sm text-haze">No bids yet</span>
        )}
      </div>
    </div>
  );
}

function BidButton({ state, myTeam, player, act, ms }) {
  const [busy, setBusy] = useState(false);
  const lot = state.lot;
  const cfg = state.config;
  let reason = null;
  if (!myTeam) reason = 'You are watching this auction.';
  else if (!lot) reason = 'Waiting for the next player.';
  else if (lot.phase !== 'bidding' || ms <= 0) reason = 'Bidding is closed for this player.';
  else if (state.paused) reason = 'The auction is paused.';
  else if (lot.leader === myTeam.code) reason = 'You have the highest bid.';
  else if (myTeam.players.length >= cfg.maxSquad) reason = 'Your squad is full.';
  else if (player?.overseas && myTeam.players.filter((p) => p.overseas).length >= cfg.maxOverseas) reason = 'You have no overseas slots left.';
  else {
    const need = Math.max(0, cfg.minSquad - myTeam.players.length - 1) * cfg.minPlayerPrice;
    if (state.nextBid > myTeam.purse - need) reason = `Not enough purse. You must keep ${money(need)} for the rest of your squad.`;
  }

  const bid = useCallback(async () => {
    if (reason || busy) return;
    setBusy(true);
    sound.unlock();
    await act('bid', { amount: state.nextBid });
    setTimeout(() => setBusy(false), 250);
  }, [reason, busy, act, state.nextBid]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() === 'b' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) bid();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bid]);

  if (!myTeam) return <p className="mt-5 text-center text-sm text-haze">{reason}</p>;
  return (
    <div className="sticky bottom-11 z-20 -mx-2 mt-6 rounded-md bg-navy/90 px-2 pb-1 pt-2 backdrop-blur">
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={bid}
        disabled={!!reason || busy}
        className="slant w-full bg-gold px-6 pb-2 pt-3 font-display text-4xl leading-none text-night shadow-gold transition hover:bg-amber disabled:cursor-not-allowed disabled:bg-panel disabled:text-haze disabled:shadow-none"
      >
        {reason ? (lot?.leader === myTeam.code ? `You lead at ${money(lot.currentBid)}` : 'Bid unavailable') : `Bid ${money(state.nextBid)}`}
      </motion.button>
      <p className="mt-2 text-center text-xs text-haze">
        {reason && lot?.leader !== myTeam.code ? `${reason} ` : 'Press B to bid. '}
        {myTeam && <>Purse left {money(myTeam.purse)}. Squad {myTeam.players.length}/{state.config.maxSquad}.</>}
      </p>
    </div>
  );
}

function BidFeed({ lot, state, players }) {
  const recent = state.events.filter((e) => e.type === 'sold' || e.type === 'unsold').slice(-8).reverse();
  return (
    <div className="scroll-thin h-full space-y-4 overflow-y-auto pr-1">
      <div>
        <h3 className="mb-2 text-sm text-haze">{lot ? `Bids for ${players.get(lot.playerId)?.name}` : 'No player on stage'}</h3>
        <ul className="space-y-1.5" aria-live="polite">
          <AnimatePresence initial={false}>
            {lot &&
              [...lot.bids].reverse().map((b, i) => (
                <motion.li
                  key={`${b.team}-${b.amount}`}
                  layout
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={`flex items-center gap-2 rounded px-2 py-1.5 ${i === 0 ? 'bg-gold/15 ring-1 ring-gold/60' : 'bg-night/40'}`}
                >
                  <TeamBadge code={b.team} size={26} />
                  <span className="flex-1 truncate text-sm">{b.by}</span>
                  <span className={`num text-2xl leading-none ${i === 0 ? 'text-gold' : 'text-haze'}`}>{money(b.amount)}</span>
                </motion.li>
              ))}
          </AnimatePresence>
          {lot && !lot.bids.length && <li className="text-sm text-haze">Waiting for the first bid at {money(lot.basePrice)}.</li>}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 text-sm text-haze">Recent results</h3>
        <ul className="space-y-1">
          {recent.length === 0 && <li className="text-sm text-haze">Nothing sold yet.</li>}
          {recent.map((e) => (
            <li key={e.id} className="flex items-center gap-2 text-sm">
              {e.team ? <TeamBadge code={e.team} size={20} /> : <span className="h-5 w-5 rounded-full border border-alarm/60" />}
              <span className="flex-1 truncate">{players.get(e.playerId)?.name}</span>
              <span className={e.type === 'sold' ? 'num text-lg text-gold' : 'text-xs text-alarm'}>{e.type === 'sold' ? money(e.amount) : 'Unsold'}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Activity({ events }) {
  return (
    <ul className="scroll-thin h-full space-y-1.5 overflow-y-auto pr-1 text-sm">
      {[...events].reverse().map((e) => (
        <li key={e.id} className="flex gap-2">
          <span className="num w-12 shrink-0 text-base text-haze">{new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <span className={e.type === 'sold' ? 'text-gold' : e.type === 'unsold' ? 'text-alarm' : ''}>{e.text}</span>
        </li>
      ))}
    </ul>
  );
}

function TeamsRail({ state, me }) {
  const { teamByCode } = useSession();
  const teams = Object.values(state.teams);
  const leader = state.lot?.leader;
  return (
    <div className="panel p-3">
      <h2 className="mb-2 font-display text-2xl leading-none">Teams</h2>
      <ul className="space-y-2">
        {teams.map((t) => {
          const owner = state.participants[t.ownerId];
          const os = t.players.filter((p) => p.overseas).length;
          const isLeader = leader === t.code;
          return (
            <motion.li
              key={t.code}
              layout
              className={`relative flex items-center gap-3 rounded-md p-2 ${isLeader ? 'bg-gold/10 ring-1 ring-gold' : me?.teamCode === t.code ? 'bg-panel ring-1 ring-lilac/60' : 'bg-night/40'}`}
            >
              <TeamBadge code={t.code} size={40} ring={isLeader} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-tight">{teamByCode[t.code]?.name}</p>
                <p className="flex items-center gap-1.5 truncate text-xs text-haze">
                  <Dot on={owner?.online} /> {owner?.name}
                </p>
              </div>
              <div className="text-right">
                <p className="num text-2xl leading-none text-gold">{money(t.purse)}</p>
                <p className="text-xs text-haze">
                  {t.players.length}/{state.config.maxSquad} players, {os} overseas
                </p>
              </div>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}

function PurseStrip({ state, pool, setName }) {
  const teams = Object.values(state.teams);
  const sold = pool.filter((p) => p.status === 'sold').length;
  const order = [...state.config.setOrder.filter((s) => state.config.includedSets.includes(s)), ...(pool.some((p) => p.setId === 'final') ? ['final'] : [])];
  return (
    <section className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
      <div className="panel p-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-display text-2xl leading-none">Purse and squad progress</h2>
          <span className="text-sm text-haze">{sold} players sold</span>
        </div>
        <ul className="space-y-2">
          {teams.map((t) => {
            const spentPct = (100 * (t.startPurse - t.purse)) / t.startPurse;
            const squadPct = (100 * t.players.length) / state.config.minSquad;
            return (
              <li key={t.code} className="grid grid-cols-[44px_1fr_1fr] items-center gap-3 text-xs">
                <span className="font-display text-lg leading-none">{t.code}</span>
                <div>
                  <div className="h-2 overflow-hidden rounded bg-night">
                    <motion.div className="h-full bg-gradient-to-r from-volt to-gold" animate={{ width: `${spentPct}%` }} />
                  </div>
                  <span className="text-haze">{Math.round(spentPct)}% of purse spent</span>
                </div>
                <div>
                  <div className="h-2 overflow-hidden rounded bg-night">
                    <motion.div className={`h-full ${t.players.length >= state.config.minSquad ? 'bg-pitch' : 'bg-lilac'}`} animate={{ width: `${Math.min(100, squadPct)}%` }} />
                  </div>
                  <span className="text-haze">
                    {t.players.length} of {state.config.minSquad} minimum
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="panel p-3">
        <h2 className="mb-2 font-display text-2xl leading-none">Auction sets</h2>
        <ol className="grid gap-1.5 sm:grid-cols-2">
          {order.filter((id) => pool.some((p) => p.setId === id)).map((id) => {
            const inSet = pool.filter((p) => p.setId === id);
            const left = inSet.filter((p) => p.status === 'pending').length;
            const current = state.currentSet === id;
            const done = state.completedSets.includes(id);
            return (
              <li key={id} className={`flex items-center justify-between rounded px-2 py-1 text-sm ${current ? 'bg-volt/30 ring-1 ring-lilac' : 'bg-night/40'}`}>
                <span className={done ? 'text-haze line-through' : ''}>{setName(id)}</span>
                <span className="num text-lg leading-none text-haze">{done ? 'done' : `${left}/${inSet.length}`}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function Ticker({ events }) {
  const items = events.filter((e) => ['sold', 'unsold', 'set', 'player', 'start'].includes(e.type)).slice(-12);
  if (!items.length) return null;
  const line = items.map((e) => e.text);
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 flex h-9 items-center overflow-hidden border-t border-gold/40 bg-night/95">
      <span className="slant-r z-10 flex h-full shrink-0 items-center bg-gold pl-3 pr-6 font-display text-lg text-night">LIVE</span>
      <div className="relative flex-1 overflow-hidden">
        <div className="ticker-track flex w-max gap-10 whitespace-nowrap text-sm">
          {[...line, ...line].map((t, i) => (
            <span key={i} className="text-chalk/90">
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function ResultOverlay({ last, players, soldCount }) {
  const [show, setShow] = useState(null);
  const seen = useRef(last?.t);
  useEffect(() => {
    if (!last || last.t === seen.current) return;
    seen.current = last.t;
    if (Date.now() - last.t > 8000 || last.status === 'skipped') return;
    setShow(last);
    if (last.status === 'sold' && (last.price >= 1000 || soldCount === 1 || soldCount % 25 === 0)) {
      confetti({ particleCount: 160, spread: 90, origin: { y: 0.35 }, colors: ['#F5B82E', '#7B2FF7', '#EEF0FF'], disableForReducedMotion: true });
    }
    const t = setTimeout(() => setShow(null), 3200);
    return () => clearTimeout(t);
  }, [last, soldCount]);
  const p = show && players.get(show.playerId);
  return (
    <AnimatePresence>
      {show && p && (
        <motion.div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-night/80 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {show.status === 'sold' && (
            <motion.svg viewBox="0 0 100 100" className="mb-2 h-20 w-20" initial={{ rotate: -60, y: -30 }} animate={{ rotate: [-60, 15, 0], y: [-30, 4, 0] }} transition={{ duration: 0.45 }} aria-hidden>
              <rect x="20" y="18" width="46" height="22" rx="4" fill="#F5B82E" transform="rotate(-30 43 29)" />
              <rect x="46" y="34" width="10" height="56" rx="3" fill="#B48CFF" transform="rotate(-30 51 62)" />
            </motion.svg>
          )}
          <motion.p
            initial={{ scale: 2.4, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: -4 }}
            transition={{ type: 'spring', stiffness: 260, damping: 14 }}
            className={`border-4 px-6 pt-2 font-display text-8xl leading-none ${show.status === 'sold' ? 'border-gold text-gold' : 'border-alarm text-alarm'}`}
          >
            {show.status === 'sold' ? 'SOLD' : 'UNSOLD'}
          </motion.p>
          <p className="mt-4 font-display text-4xl">{p.name}</p>
          {show.status === 'sold' && (
            <div className="mt-2 flex items-center gap-3">
              <TeamBadge code={show.team} size={44} ring />
              <span className="num text-5xl text-gold">{money(show.price)}</span>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
