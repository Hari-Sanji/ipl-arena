import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSession } from '../lib/session.jsx';
import { money } from '../lib/format.js';
import { Button, Dot, TeamBadge } from './ui.jsx';
import Chat from './Chat.jsx';
import AuctionSettings from './AuctionSettings.jsx';

export default function Lobby({ state, me, isAdmin, act }) {
  const { meta } = useSession();
  const [copied, setCopied] = useState(false);
  const owners = Object.fromEntries(Object.values(state.participants).filter((p) => p.teamCode).map((p) => [p.teamCode, p]));
  const participants = Object.values(state.participants).sort((a, b) => a.joinedAt - b.joinedAt);
  const claimed = participants.filter((p) => p.teamCode).length;
  const link = `${window.location.origin}/room/${state.code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <main className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 lg:grid-cols-[1fr_360px]">
      <section className="space-y-6">
        <div className="panel relative overflow-hidden p-5">
          <div className="floodlights opacity-60" aria-hidden />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-haze">Room code</p>
              <p className="num text-7xl leading-[0.8] tracking-[0.18em] text-gold">{state.code}</p>
              <p className="mt-2 text-sm text-haze">Friends join from the home page with this code, or with the link.</p>
            </div>
            <Button onClick={copy}>{copied ? 'Link copied' : 'Copy invite link'}</Button>
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-4xl leading-none">{isAdmin ? 'Franchises' : me?.teamCode ? 'Your franchise' : 'Pick your franchise'}</h2>
            <span className="text-sm text-haze">{claimed} of 10 taken</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {(meta?.teams || []).map((t) => {
              const owner = owners[t.code];
              const mine = me?.teamCode === t.code;
              const takenByOther = owner && !mine;
              return (
                <motion.button
                  key={t.code}
                  whileTap={{ scale: 0.97 }}
                  disabled={isAdmin || takenByOther}
                  onClick={() => (mine ? act('team:release') : act('team:select', { team: t.code }))}
                  className={`group relative flex flex-col items-center gap-2 overflow-hidden rounded-md border p-4 text-center transition ${
                    mine ? 'border-gold bg-panel shadow-gold' : takenByOther ? 'border-line/50 bg-navy/40 opacity-70' : 'border-line bg-navy/70 hover:border-lilac'
                  } disabled:cursor-default`}
                  style={{ backgroundImage: `linear-gradient(160deg, ${t.primary}33, transparent 60%)` }}
                  aria-pressed={mine}
                >
                  <TeamBadge code={t.code} size={56} ring={mine} />
                  <span className="text-sm font-semibold leading-tight">{t.name}</span>
                  <span className={`text-xs ${owner ? 'text-chalk' : 'text-haze'}`}>
                    {owner ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Dot on={owner.online} /> {mine ? 'You. Tap to leave' : owner.name}
                      </span>
                    ) : isAdmin ? (
                      'Open'
                    ) : (
                      'Tap to pick'
                    )}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        {isAdmin && (
          <div className="panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-4xl leading-none text-gold">Auction settings</h2>
              <Button variant="gold" size="lg" disabled={claimed < 2} onClick={() => act('admin:action', { type: 'start' })}>
                Start the auction
              </Button>
            </div>
            {claimed < 2 && <p className="mb-4 text-sm text-haze">At least 2 franchises need an owner before you can start.</p>}
            <AuctionSettings state={state} act={act} />
          </div>
        )}
        {!isAdmin && (
          <div className="panel p-5 text-sm text-haze">
            <p>
              <span className="text-chalk">Rules for this room:</span> {state.config.timerSeconds}-second countdown that resets on every bid, purse{' '}
              {money(state.config.purse)}, squad of {state.config.minSquad} to {state.config.maxSquad} players, at most {state.config.maxOverseas} overseas.
            </p>
            <p className="mt-2">The auctioneer starts the auction when everyone is ready.</p>
          </div>
        )}
      </section>

      <aside className="space-y-6">
        <div className="panel p-4">
          <h2 className="mb-3 font-display text-3xl leading-none">In the room</h2>
          {participants.length === 0 && <p className="text-sm text-haze">Nobody has joined yet. Share the code.</p>}
          <ul className="space-y-2">
            {participants.map((p) => (
              <li key={p.userId} className="flex items-center gap-3">
                {p.teamCode ? <TeamBadge code={p.teamCode} size={30} /> : <span className="h-[30px] w-[30px] rounded-full border border-dashed border-line" />}
                <span className="flex-1 truncate">{p.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-haze">
                  <Dot on={p.online} />
                  {p.online ? 'Online' : 'Away'}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="panel p-4">
          <h2 className="mb-3 font-display text-3xl leading-none">Room chat</h2>
          <Chat chat={state.chat} act={act} />
        </div>
      </aside>
    </main>
  );
}
