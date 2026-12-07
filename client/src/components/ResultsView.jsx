import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { downloadFile } from '../lib/api.js';
import { money, dateTime } from '../lib/format.js';
import { useSession } from '../lib/session.jsx';
import { Button, TeamBadge } from './ui.jsx';
import PlayerProfile from './PlayerProfile.jsx';

// Chart palette, validated for colour-blind separation on the dark panel colour.
const C = { batting: '#C98C0C', bowling: '#9B6FF0', allRounder: '#1FA89C', balance: '#EE6440', muted: '#3A4683' };
const axis = { stroke: '#9AA2D6', fontSize: 12 };
const tooltipStyle = { contentStyle: { background: '#0D1538', border: '1px solid #28336E', borderRadius: 6, color: '#EEF0FF' }, cursor: { fill: 'rgba(180,140,255,.08)' } };

function ScoreBar({ label, value, color }) {
  return (
    <div className="text-xs">
      <div className="flex justify-between text-haze">
        <span>{label}</span>
        <span className="num text-base text-chalk">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-night">
        <motion.div className="h-full rounded" style={{ background: color }} initial={{ width: 0 }} whileInView={{ width: `${value}%` }} viewport={{ once: true }} transition={{ duration: 0.8 }} />
      </div>
    </div>
  );
}

export default function ResultsView({ history: h, downloadPath }) {
  const { players, teamByCode } = useSession();
  const a = h.analysis;
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState('');
  const top = a.teams.slice(0, 10);
  const winner = top[0];

  useEffect(() => {
    if (Date.now() - h.completedAt < 60000) confetti({ particleCount: 220, spread: 110, origin: { y: 0.3 }, colors: ['#F5B82E', '#7B2FF7', '#EEF0FF'], disableForReducedMotion: true });
  }, [h.completedAt]);

  const breakdown = top.map((t) => ({ team: t.code, Batting: t.batting, Bowling: t.bowling, 'All-rounders': t.allRounder, Balance: t.balance }));
  const spend = a.teams.map((t) => ({ team: t.code, Spent: t.spent / 100, Left: t.purseLeft / 100 }));
  const scatter = useMemo(
    () => h.sold.map((s) => ({ name: s.name, team: s.team, price: s.price / 100, rating: players?.get(s.id)?.rating?.overall ?? 0 })),
    [h.sold, players],
  );

  async function excel() {
    setBusy('xlsx');
    try {
      await downloadFile(downloadPath, `IPL-ARENA-${h.roomCode}-results.xlsx`);
    } finally {
      setBusy('');
    }
  }
  async function pdf() {
    setBusy('pdf');
    try {
      const { exportPdf } = await import('../lib/pdf.js');
      exportPdf(h);
    } finally {
      setBusy('');
    }
  }

  return (
    <main className="mx-auto max-w-[1300px] space-y-8 px-4 py-8">
      <section className="panel neon-edge relative overflow-hidden p-6">
        <div className="floodlights" aria-hidden />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-sm text-haze">
              {h.roomName}, completed {dateTime(h.completedAt)}
            </p>
            <h1 className="font-display text-6xl leading-[0.85]">Final squad rankings</h1>
            <p className="mt-2 max-w-xl text-sm text-haze">{a.method.disclaimer}</p>
          </div>
          {winner && (
            <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', delay: 0.2 }} className="flex items-center gap-4">
              <TeamBadge code={winner.code} size={84} ring />
              <div>
                <p className="text-sm text-gold">Top ranked squad</p>
                <p className="font-display text-4xl leading-none">{winner.name}</p>
                <p className="text-sm text-haze">
                  Managed by {winner.owner}, score <span className="num text-2xl text-gold">{winner.overall}</span>/100
                </p>
              </div>
            </motion.div>
          )}
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2">
          <Button variant="gold" onClick={excel} disabled={busy === 'xlsx'}>
            Download Excel
          </Button>
          <Button onClick={pdf} disabled={busy === 'pdf'}>
            Download PDF
          </Button>
        </div>
      </section>

      {/* Ranking table */}
      <section>
        <h2 className="mb-3 font-display text-4xl leading-none">Top {top.length} team ranking</h2>
        <ol className="space-y-3">
          {top.map((t, i) => (
            <motion.li
              key={t.code}
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className={`panel grid items-center gap-4 p-4 md:grid-cols-[56px_220px_110px_1fr] ${i === 0 ? 'border-gold/70 shadow-gold' : ''}`}
            >
              <span className="num text-6xl leading-none text-haze">{t.rank}</span>
              <div className="flex items-center gap-3">
                <TeamBadge code={t.code} size={48} />
                <div className="min-w-0">
                  <p className="font-semibold leading-tight">{t.name}</p>
                  <p className="text-xs text-haze">{t.owner}</p>
                </div>
              </div>
              <div>
                <p className="num text-5xl leading-none text-gold">{t.overall}</p>
                <p className="text-xs text-haze">overall /100</p>
              </div>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                  <ScoreBar label="Batting" value={t.batting} color={C.batting} />
                  <ScoreBar label="Bowling" value={t.bowling} color={C.bowling} />
                  <ScoreBar label="All-rounders" value={t.allRounder} color={C.allRounder} />
                  <ScoreBar label="Balance" value={t.balance} color={C.balance} />
                </div>
                <p className="text-sm text-chalk/85">{t.explanation}</p>
              </div>
            </motion.li>
          ))}
        </ol>
      </section>

      {/* Awards */}
      <section>
        <h2 className="mb-3 font-display text-4xl leading-none">Auction awards</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Object.values(a.awards)
            .filter(Boolean)
            .map((aw) => (
              <div key={aw.label} className="panel p-4">
                <p className="text-sm text-haze">{aw.label}</p>
                <div className="mt-2 flex items-center gap-2">
                  <TeamBadge code={aw.team} size={36} />
                  <span className="font-semibold leading-tight">{aw.name}</span>
                </div>
                <p className="mt-1 text-xs text-haze">{aw.detail || `Score ${aw.value}/100`}</p>
              </div>
            ))}
        </div>
      </section>

      {/* Charts */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-4">
          <h3 className="font-display text-2xl leading-none">Score breakdown by team</h3>
          <p className="mb-2 text-xs text-haze">Each part is out of 100.</p>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={breakdown} barGap={2} barCategoryGap="22%">
              <CartesianGrid stroke="#28336E" strokeOpacity={0.5} vertical={false} />
              <XAxis dataKey="team" tick={axis} stroke="#28336E" />
              <YAxis domain={[0, 100]} tick={axis} stroke="#28336E" width={32} />
              <Tooltip {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#EEF0FF' }} />
              <Bar dataKey="Batting" fill={C.batting} radius={[4, 4, 0, 0]} animationDuration={900} />
              <Bar dataKey="Bowling" fill={C.bowling} radius={[4, 4, 0, 0]} animationDuration={900} />
              <Bar dataKey="All-rounders" fill={C.allRounder} radius={[4, 4, 0, 0]} animationDuration={900} />
              <Bar dataKey="Balance" fill={C.balance} radius={[4, 4, 0, 0]} animationDuration={900} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="panel p-4">
          <h3 className="font-display text-2xl leading-none">Spending by team</h3>
          <p className="mb-2 text-xs text-haze">In crore. Spent plus left equals the starting purse.</p>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={spend} layout="vertical" barCategoryGap="25%">
              <CartesianGrid stroke="#28336E" strokeOpacity={0.5} horizontal={false} />
              <XAxis type="number" tick={axis} stroke="#28336E" />
              <YAxis type="category" dataKey="team" tick={axis} stroke="#28336E" width={44} />
              <Tooltip {...tooltipStyle} formatter={(v) => `₹${v} Cr`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Spent" stackId="p" fill={C.batting} animationDuration={900} />
              <Bar dataKey="Left" stackId="p" fill={C.muted} radius={[0, 4, 4, 0]} animationDuration={900} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="panel p-4 lg:col-span-2">
          <h3 className="font-display text-2xl leading-none">Price paid against player rating</h3>
          <p className="mb-2 text-xs text-haze">Players high and to the left were bargains. Hover a dot for the player.</p>
          <ResponsiveContainer width="100%" height={320}>
            <ScatterChart margin={{ left: 0, right: 16, top: 8, bottom: 16 }}>
              <CartesianGrid stroke="#28336E" strokeOpacity={0.5} />
              <XAxis type="number" dataKey="price" name="Price" unit=" Cr" tick={axis} stroke="#28336E" label={{ value: 'Price (₹ Cr)', position: 'insideBottom', offset: -8, fill: '#9AA2D6', fontSize: 12 }} />
              <YAxis type="number" dataKey="rating" name="Rating" domain={[0, 100]} tick={axis} stroke="#28336E" width={32} />
              <ZAxis range={[70, 70]} />
              <Tooltip
                {...tooltipStyle}
                content={({ payload }) => {
                  const d = payload?.[0]?.payload;
                  if (!d) return null;
                  return (
                    <div className="rounded border border-line bg-navy px-3 py-2 text-sm">
                      <p className="font-semibold">{d.name}</p>
                      <p className="text-haze">
                        {teamByCode[d.team]?.name}: ₹{d.price} Cr, rating {d.rating}
                      </p>
                    </div>
                  );
                }}
              />
              <Scatter data={scatter} fill={C.bowling} stroke="#0D1538" strokeWidth={2} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Value picks and most expensive */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-4">
          <h3 className="font-display text-2xl leading-none">Most valuable purchases</h3>
          <p className="mb-3 text-xs text-haze">Highest rating per crore spent (players rated 35 or more).</p>
          <ul className="space-y-2">
            {a.valuePicks.map((v) => (
              <li key={v.playerId} className="flex items-center gap-3">
                <TeamBadge code={v.team} size={28} />
                <button className="flex-1 truncate text-left hover:underline" onClick={() => setProfile(players?.get(v.playerId))}>
                  {v.name}
                </button>
                <span className="text-sm text-haze">
                  {money(v.price)}, rated {v.rating}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="panel p-4">
          <h3 className="font-display text-2xl leading-none">Highest bids</h3>
          <p className="mb-3 text-xs text-haze">The most expensive players of the auction.</p>
          <ol className="space-y-2">
            {a.mostExpensive.map((v, i) => (
              <li key={v.playerId} className="flex items-center gap-3">
                <span className="num w-6 text-2xl leading-none text-haze">{i + 1}</span>
                <TeamBadge code={v.team} size={28} />
                <button className="flex-1 truncate text-left hover:underline" onClick={() => setProfile(players?.get(v.playerId))}>
                  {v.name}
                </button>
                <span className="num text-2xl leading-none text-gold">{money(v.price)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Squads */}
      <section>
        <h2 className="mb-3 font-display text-4xl leading-none">Squads</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {a.teams.map((t) => {
            const team = h.teams.find((x) => x.code === t.code);
            return (
              <div key={t.code} className="panel p-4">
                <div className="flex items-center gap-3">
                  <TeamBadge code={t.code} size={40} />
                  <div className="flex-1">
                    <p className="font-semibold leading-tight">{t.name}</p>
                    <p className="text-xs text-haze">
                      {t.squadSize} players ({t.indian} Indian, {t.overseas} overseas). Used {t.utilization}% of purse, {money(t.purseLeft)} left.
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-haze">
                  {t.roles.BAT} batters, {t.roles.WK} keepers, {t.roles.AR} all-rounders, {t.roles.BOWL} bowlers ({t.pace} pace, {t.spin} spin options)
                </p>
                {t.weaknesses.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-alarm/90">
                    {t.weaknesses.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
                <ul className="mt-3 divide-y divide-line/40 text-sm">
                  {[...(team?.players || [])]
                    .sort((x, y) => y.price - x.price)
                    .map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 py-1">
                        <button className="truncate text-left hover:underline" onClick={() => setProfile(players?.get(p.id))}>
                          {p.name} <span className="text-xs text-haze">{p.role}</span>
                        </button>
                        <span className="num text-lg leading-none text-gold">{money(p.price)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="font-display text-3xl leading-none">How the scores work</h2>
        <p className="mt-2 text-sm text-haze">{a.method.summary}</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-chalk/85">
          {a.method.parts.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-gold">{a.method.disclaimer}</p>
        {h.unsold.length > 0 && (
          <p className="mt-3 text-xs text-haze">
            Unsold: {h.unsold.length} players. Total spent: {a.totals.moneySpentText} on {a.totals.playersSold} players across {h.totalBids} bids.
          </p>
        )}
      </section>
      <PlayerProfile player={profile} onClose={() => setProfile(null)} />
    </main>
  );
}
