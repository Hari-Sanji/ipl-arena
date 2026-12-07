import { useMemo, useState } from 'react';
import { useSession } from '../lib/session.jsx';
import { money } from '../lib/format.js';
import { Button, Modal, PlayerAvatar, RolePill, TeamBadge } from './ui.jsx';

// The auctioneer's control desk, shown under the stage for the admin only.
export default function AdminConsole({ state, pool, act, setName, onProfile }) {
  const { players } = useSession();
  const [picker, setPicker] = useState(false);
  const [monitor, setMonitor] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const lot = state.lot;
  const a = (type, extra) => act('admin:action', { type, ...extra });

  const order = state.config.setOrder.filter((s) => state.config.includedSets.includes(s));
  const pendingIn = (id) => pool.filter((p) => p.setId === id && p.status === 'pending');
  const anyPending = pool.some((p) => p.status === 'pending');
  const leftovers = pool.filter((p) => p.status === 'unsold' || p.status === 'skipped').length;
  const short = Object.values(state.teams).filter((t) => t.players.length < state.config.minSquad);
  const leaderTeam = lot?.leader;

  return (
    <div className="panel mt-4 border-gold/40 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-3xl leading-none text-gold">Auctioneer desk</h2>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setMonitor(true)}>
            Bidding activity
          </Button>
          {state.paused ? (
            <Button size="sm" variant="volt" onClick={() => a('resume')}>
              Resume auction
            </Button>
          ) : (
            <Button size="sm" onClick={() => a('pause')}>
              Pause auction
            </Button>
          )}
        </div>
      </div>

      {/* Decision after the clock runs out */}
      {lot?.phase === 'closed' && (
        <div className="mb-4 rounded-md border border-gold bg-gold/10 p-4">
          <p className="font-display text-2xl leading-none">Time is up for {players.get(lot.playerId)?.name}</p>
          <p className="mt-1 text-sm text-haze">
            {leaderTeam ? `${leaderTeam} has the highest bid at ${money(lot.currentBid)}.` : 'Nobody bid on this player.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {leaderTeam && (
              <Button variant="gold" size="lg" onClick={() => a('sell')}>
                Confirm sold to {leaderTeam}
              </Button>
            )}
            <Button variant="danger" size="lg" onClick={() => a('unsold')}>
              Mark unsold
            </Button>
          </div>
        </div>
      )}

      {lot?.phase === 'bidding' && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button variant="gold" disabled={!leaderTeam} onClick={() => a('sell')}>
            Sell now{leaderTeam ? ` to ${leaderTeam}` : ''}
          </Button>
          <Button variant="danger" onClick={() => a('unsold')}>
            Mark unsold now
          </Button>
          <Button onClick={() => a('skip')}>Skip player</Button>
        </div>
      )}

      {!lot && state.currentSet && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button variant="gold" size="lg" disabled={state.paused} onClick={() => a('present')}>
            Bring out next player
          </Button>
          <Button onClick={() => setPicker(true)} disabled={state.paused}>
            Choose a player
          </Button>
          <Button variant="danger" onClick={() => a('endSet')}>
            End set and skip the rest
          </Button>
          <span className="text-sm text-haze">
            {pendingIn(state.currentSet).length} left in {setName(state.currentSet)}
          </span>
        </div>
      )}

      {!lot && !state.currentSet && (
        <div className="mb-4">
          <p className="mb-2 text-sm text-haze">{anyPending ? 'Open the next set.' : 'All sets are done.'}</p>
          <div className="flex flex-wrap gap-2">
            {order.map((id) => {
              const n = pendingIn(id).length;
              if (!n) return null;
              return (
                <Button key={id} variant="volt" onClick={() => a('startSet', { setId: id })}>
                  Open {setName(id)} ({n})
                </Button>
              );
            })}
            {!anyPending && leftovers > 0 && (
              <Button variant="volt" onClick={() => a('finalRound')}>
                Start final round with {leftovers} unsold players
              </Button>
            )}
            <Button variant="gold" disabled={anyPending} onClick={() => setConfirmEnd(true)}>
              Complete auction
            </Button>
          </div>
          {!anyPending && short.length > 0 && (
            <p className="mt-2 text-sm text-alarm">
              Still short of {state.config.minSquad} players: {short.map((t) => `${t.code} (${t.players.length})`).join(', ')}. Run a final round before completing.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line/60 pt-3 text-sm">
        <span className="text-haze">Countdown</span>
        {[6, 10].map((s) => (
          <button
            key={s}
            disabled={lot?.phase === 'bidding'}
            onClick={() => a('config', { config: { timerSeconds: s } })}
            className={`num rounded px-3 pt-0.5 text-xl ${state.config.timerSeconds === s ? 'bg-gold text-night' : 'border border-line text-haze'} disabled:opacity-40`}
          >
            {s}s
          </button>
        ))}
        <span className="ml-2 text-haze">Increments</span>
        <select
          value={state.config.incrementMode === 'ipl' ? 'ipl' : String(state.config.fixedIncrement)}
          disabled={lot?.phase === 'bidding'}
          onChange={(e) =>
            a('config', { config: e.target.value === 'ipl' ? { incrementMode: 'ipl' } : { incrementMode: 'fixed', fixedIncrement: Number(e.target.value) } })
          }
          className="rounded border border-line bg-night px-2 py-1"
        >
          <option value="ipl">IPL slabs</option>
          {[5, 10, 20, 25, 50, 100].map((v) => (
            <option key={v} value={v}>
              Fixed {money(v)}
            </option>
          ))}
        </select>
        {lot?.phase === 'bidding' && <span className="text-xs text-haze">Change these between players.</span>}
      </div>

      <PlayerPicker open={picker} onClose={() => setPicker(false)} ids={state.currentSet ? pendingIn(state.currentSet).map((p) => p.id) : []} onPick={(id) => {
        setPicker(false);
        a('present', { playerId: id });
      }} onProfile={onProfile} />
      <Monitor open={monitor} onClose={() => setMonitor(false)} state={state} />
      <Modal open={confirmEnd} onClose={() => setConfirmEnd(false)} title="Complete the auction?">
        <p className="text-haze">This locks every squad, saves the auction to history and shows everyone the rankings. It cannot be undone.</p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="gold"
            onClick={async () => {
              setConfirmEnd(false);
              await a('complete');
            }}
          >
            Complete and rank squads
          </Button>
          <Button onClick={() => setConfirmEnd(false)}>Keep going</Button>
        </div>
      </Modal>
    </div>
  );
}

function PlayerPicker({ open, onClose, ids, onPick, onProfile }) {
  const { players } = useSession();
  const [q, setQ] = useState('');
  const list = useMemo(
    () =>
      ids
        .map((id) => players.get(id))
        .filter((p) => p && p.name.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => b.basePrice - a.basePrice || b.rating.overall - a.rating.overall),
    [ids, players, q],
  );
  return (
    <Modal open={open} onClose={onClose} title="Choose the next player" wide>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search players" className="mb-3 w-full rounded border border-line bg-night px-3 py-2" />
      <ul className="grid gap-2 sm:grid-cols-2">
        {list.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded bg-night/50 p-2">
            <PlayerAvatar player={p} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.name}</p>
              <p className="flex items-center gap-2 text-xs text-haze">
                <RolePill roleCode={p.roleCode}>{p.role}</RolePill> {p.nationality}, base {money(p.basePrice)}
              </p>
            </div>
            <button className="text-xs text-lilac underline" onClick={() => onProfile(p)}>
              Stats
            </button>
            <Button size="sm" variant="gold" onClick={() => onPick(p.id)}>
              Bring out
            </Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function Monitor({ open, onClose, state }) {
  const rows = Object.values(state.teams).map((t) => {
    const bids = state.bidLog.filter((b) => b.team === t.code);
    return { t, bids: bids.length, top: bids.reduce((m, b) => Math.max(m, b.amount), 0), last: bids.at(-1) };
  });
  return (
    <Modal open={open} onClose={onClose} title="Bidding activity" wide>
      <table className="w-full text-sm">
        <thead className="text-left text-haze">
          <tr>
            <th className="py-1">Team</th>
            <th>Owner</th>
            <th>Bids</th>
            <th>Highest bid</th>
            <th>Spent</th>
            <th>Purse left</th>
            <th>Last bid</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ t, bids, top, last }) => (
            <tr key={t.code} className="border-t border-line/40">
              <td className="py-2">
                <TeamBadge code={t.code} size={28} />
              </td>
              <td>{state.participants[t.ownerId]?.name}</td>
              <td className="num text-lg">{bids}</td>
              <td className="num text-lg">{top ? money(top) : '—'}</td>
              <td className="num text-lg">{money(t.startPurse - t.purse)}</td>
              <td className="num text-lg text-gold">{money(t.purse)}</td>
              <td className="text-xs text-haze">{last ? new Date(last.t).toLocaleTimeString() : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}
