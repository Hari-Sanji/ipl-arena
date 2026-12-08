import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { money } from '../lib/format.js';
import { useSession } from '../lib/session.jsx';
import { Button, Select } from './ui.jsx';

// Admin-only settings shown in the lobby before the auction starts.
export default function AuctionSettings({ state, act }) {
  const { meta } = useSession();
  const [cfg, setCfg] = useState(state.config);
  const [preview, setPreview] = useState(null);
  const [saved, setSaved] = useState(true);

  const serverCfg = JSON.stringify(state.config);
  useEffect(() => {
    setCfg(JSON.parse(serverCfg));
    setSaved(true);
  }, [serverCfg]);

  useEffect(() => {
    api('/admin/set-preview', { method: 'POST', body: { setOrder: cfg.setOrder, includedSets: cfg.includedSets } })
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [cfg.setOrder, cfg.includedSets]);

  const sets = Object.fromEntries((meta?.sets || []).map((s) => [s.id, s]));
  const update = (patch) => {
    const next = { ...cfg, ...patch };
    if (next.maxSquad < next.minSquad) next.maxSquad = next.minSquad;
    if (next.maxOverseas > next.maxSquad) next.maxOverseas = next.maxSquad;
    setCfg(next);
    setSaved(false);
  };
  const move = (i, d) => {
    const order = [...cfg.setOrder];
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    update({ setOrder: order });
  };
  const toggle = (id) => {
    const inc = cfg.includedSets.includes(id) ? cfg.includedSets.filter((x) => x !== id) : [...cfg.includedSets, id];
    update({ includedSets: inc });
  };
  const claimed = Object.values(state.participants).filter((p) => p.teamCode);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <span className="mb-1 block text-sm font-medium text-haze">Countdown per bid</span>
          <div className="flex overflow-hidden rounded border border-line">
            {[6, 10].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => update({ timerSeconds: s })}
                className={`num flex-1 pt-1 text-2xl ${cfg.timerSeconds === s ? 'bg-gold text-night' : 'text-haze hover:bg-panel'}`}
                aria-pressed={cfg.timerSeconds === s}
              >
                {s} sec
              </button>
            ))}
          </div>
        </div>
        <Select label="Bid increments" value={cfg.incrementMode} onChange={(e) => update({ incrementMode: e.target.value })}>
          <option value="ipl">IPL slabs (5L to 1 Cr, 10L to 2 Cr, 20L to 5 Cr, then 25L)</option>
          <option value="fixed">Fixed amount</option>
        </Select>
        {cfg.incrementMode === 'fixed' && (
          <Select label="Fixed increment" value={cfg.fixedIncrement} onChange={(e) => update({ fixedIncrement: Number(e.target.value) })}>
            {[5, 10, 20, 25, 50, 100].map((v) => (
              <option key={v} value={v}>
                {money(v)}
              </option>
            ))}
          </Select>
        )}
        <Select label="Starting purse for every team" value={cfg.purse} onChange={(e) => update({ purse: Number(e.target.value) })}>
          {[5000, 8000, 10000, 12000, 15000, 20000].map((v) => (
            <option key={v} value={v}>
              {money(v)}
            </option>
          ))}
        </Select>
        <Select label="Minimum squad size" value={cfg.minSquad} onChange={(e) => update({ minSquad: Number(e.target.value) })}>
          {Array.from({ length: 22 }, (_, i) => i + 1).map((v) => (
            <option key={v} value={v}>
              {v} players
            </option>
          ))}
        </Select>
        <Select label="Maximum squad size" value={cfg.maxSquad} onChange={(e) => update({ maxSquad: Number(e.target.value) })}>
          {Array.from({ length: 25 }, (_, i) => i + 1).filter((v) => v >= cfg.minSquad).map((v) => (
            <option key={v} value={v}>
              {v} players
            </option>
          ))}
        </Select>
        <Select label="Overseas players allowed per team" value={cfg.maxOverseas} onChange={(e) => update({ maxOverseas: Number(e.target.value) })}>
          {Array.from({ length: Math.min(12, cfg.maxSquad) + 1 }, (_, i) => i).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </Select>
      </div>

      {claimed.length > 0 && (
        <details className="rounded border border-line/60 p-3">
          <summary className="cursor-pointer text-sm font-medium text-haze">Give a team a different purse</summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {claimed.map((p) => (
              <Select
                key={p.teamCode}
                label={`${p.teamCode} (${p.name})`}
                value={cfg.teamPurses?.[p.teamCode] || ''}
                onChange={(e) => update({ teamPurses: { ...cfg.teamPurses, [p.teamCode]: e.target.value ? Number(e.target.value) : undefined } })}
              >
                <option value="">Same as everyone ({money(cfg.purse)})</option>
                {[5000, 8000, 10000, 12000, 15000, 20000].map((v) => (
                  <option key={v} value={v}>
                    {money(v)}
                  </option>
                ))}
              </Select>
            ))}
          </div>
        </details>
      )}

      <div>
        <h3 className="font-display text-2xl leading-none">Set order</h3>
        <p className="mb-2 text-sm text-haze">
          Each player goes into the first set below that fits them, so nobody appears twice. Move sets up or down to change where players land.
        </p>
        <ol className="space-y-1">
          {cfg.setOrder.map((id, i) => {
            const on = cfg.includedSets.includes(id);
            const n = preview?.counts?.[id];
            return (
              <li key={id} className={`flex items-center gap-2 rounded px-2 py-1.5 ${on ? 'bg-panel' : 'bg-transparent opacity-60'}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(id)} className="h-4 w-4 accent-[#FFB21A]" aria-label={`Include ${sets[id]?.name}`} />
                <span className="flex-1 text-sm">
                  <span className="text-haze">Set {sets[id]?.number}:</span> {sets[id]?.name}
                </span>
                <span className="num w-16 text-right text-lg text-gold">{on ? `${n ?? '…'}` : 'off'}</span>
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="px-1 text-haze hover:text-chalk disabled:opacity-30" aria-label="Move up">
                  ▲
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === cfg.setOrder.length - 1} className="px-1 text-haze hover:text-chalk disabled:opacity-30" aria-label="Move down">
                  ▼
                </button>
              </li>
            );
          })}
        </ol>
        {preview?.excluded > 0 && <p className="mt-1 text-xs text-haze">{preview.excluded} players are not in any included set.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="volt" disabled={saved} onClick={() => act('admin:action', { type: 'config', config: cfg })}>
          {saved ? 'Settings saved' : 'Save settings'}
        </Button>
      </div>
    </div>
  );
}
