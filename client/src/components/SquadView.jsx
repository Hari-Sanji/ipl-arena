import { useMemo } from 'react';
import { useSession } from '../lib/session.jsx';
import { money } from '../lib/format.js';
import { Dot, Modal, PlayerAvatar, RolePill, TeamBadge } from './ui.jsx';

const ROLES = [
  ['BAT', 'batter'],
  ['WK', 'keeper'],
  ['AR', 'all-rounder'],
  ['BOWL', 'bowler'],
];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// One team's squad during the auction: purse, slots left, role mix and every player bought.
export function SquadView({ state, code, onPlayer }) {
  const { players, teamByCode } = useSession();
  const team = state.teams[code];
  const cfg = state.config;
  const bought = useMemo(
    () =>
      (team?.players || [])
        .map((x) => ({ ...players.get(x.playerId), price: x.price }))
        .filter((p) => p.id)
        .sort((a, b) => b.price - a.price),
    [team, players],
  );
  if (!team) return <p className="text-sm text-haze">This team is not in the auction.</p>;
  const owner = state.participants[team.ownerId];
  const overseas = bought.filter((p) => p.overseas).length;
  const need = Math.max(0, cfg.minSquad - bought.length);
  const roleCount = Object.fromEntries(ROLES.map(([r]) => [r, bought.filter((p) => p.roleCode === r).length]));

  return (
    <div>
      <div className="flex items-center gap-3">
        <TeamBadge code={code} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{teamByCode[code]?.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-haze">
            <Dot on={owner?.online} /> {owner?.name}
          </p>
        </div>
        <div className="text-right">
          <p className="num text-3xl leading-none text-gold">{money(team.purse)}</p>
          <p className="text-xs text-haze">left of {money(team.startPurse)}</p>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded bg-night px-2 py-1.5">
          <dt className="text-xs text-haze">Players</dt>
          <dd className="num text-2xl leading-none">
            {bought.length}/{cfg.maxSquad}
          </dd>
        </div>
        <div className="rounded bg-night px-2 py-1.5">
          <dt className="text-xs text-haze">Overseas</dt>
          <dd className="num text-2xl leading-none">
            {overseas}/{cfg.maxOverseas}
          </dd>
        </div>
        <div className="rounded bg-night px-2 py-1.5">
          <dt className="text-xs text-haze">Still needed</dt>
          <dd className={`num text-2xl leading-none ${need ? 'text-alarm' : 'text-pitch'}`}>{need}</dd>
        </div>
      </dl>

      <p className="mt-2 text-xs text-haze">
        {ROLES.map(([r, word]) => plural(roleCount[r], word)).join(', ')}. Spent {money(team.startPurse - team.purse)}.
      </p>

      {bought.length === 0 ? (
        <p className="mt-4 rounded border border-dashed border-line p-4 text-center text-sm text-haze">No players bought yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line/60">
          {bought.map((p) => (
            <li key={p.id}>
              <button className="flex w-full items-center gap-2.5 py-2 text-left hover:bg-panel/60" onClick={() => onPlayer?.(p)}>
                <PlayerAvatar player={p} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-haze">
                    <RolePill roleCode={p.roleCode}>{p.role}</RolePill>
                    {p.overseas && <span>Overseas</span>}
                  </span>
                </span>
                <span className="num text-xl leading-none text-gold">{money(p.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Tab content: pick any team; starts on your own.
export function SquadsTab({ state, me, selected, onSelect, onPlayer }) {
  const codes = Object.keys(state.teams);
  const code = selected || me?.teamCode || codes[0];
  return (
    <div className="scroll-thin h-full overflow-y-auto pr-1">
      <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Choose a team">
        {codes.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={c === code}
            onClick={() => onSelect(c)}
            className={`rounded-full p-0.5 ${c === code ? 'ring-2 ring-gold' : 'opacity-70 hover:opacity-100'}`}
            title={c === me?.teamCode ? 'Your team' : c}
          >
            <TeamBadge code={c} size={30} />
          </button>
        ))}
      </div>
      <SquadView state={state} code={code} onPlayer={onPlayer} />
    </div>
  );
}

export function SquadModal({ state, code, onClose, onPlayer }) {
  const { teamByCode } = useSession();
  return (
    <Modal open={!!code} onClose={onClose} title={code ? `${teamByCode[code]?.name} squad` : ''}>
      {code && <SquadView state={state} code={code} onPlayer={onPlayer} />}
    </Modal>
  );
}
