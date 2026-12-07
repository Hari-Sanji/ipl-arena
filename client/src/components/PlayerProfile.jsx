import { Modal, PlayerAvatar, RolePill } from './ui.jsx';
import { money, na } from '../lib/format.js';

const SEASONS = ['2026', '2025', '2024'];

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line/50 py-1.5 text-sm">
      <span className="text-haze">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

export function seasonLine(p) {
  // One-line summary of the most recent season with data.
  for (const yr of SEASONS) {
    const s = p?.stats?.seasons?.[yr];
    if (!s) continue;
    const bat = s.bat.innings ? `${s.bat.runs} runs, SR ${s.bat.strikeRate ?? '—'}` : null;
    const bowl = s.bowl.balls ? `${s.bowl.wickets} wkts, econ ${s.bowl.economy ?? '—'}` : null;
    const main = p.roleCode === 'BOWL' ? [bowl, bat] : p.roleCode === 'AR' ? [bat, bowl] : [bat];
    return { year: yr, text: main.filter(Boolean).join('; ') || `${s.matches} matches` };
  }
  return null;
}

export default function PlayerProfile({ player: p, onClose }) {
  if (!p) return null;
  const career = p.stats?.career;
  return (
    <Modal open={!!p} onClose={onClose} title={p.name} wide>
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <div>
          <PlayerAvatar player={p} size={120} />
          <div className="mt-3 flex flex-wrap gap-1.5">
            <RolePill roleCode={p.roleCode}>{p.role}</RolePill>
            <span className="rounded-sm bg-panel px-1.5 pt-0.5 text-xs">{p.category}</span>
          </div>
          <div className="mt-3">
            <Row label="Nationality" value={p.nationality} />
            <Row label="Age" value={na(p.age)} />
            <Row label="Batting" value={na(p.battingStyle)} />
            <Row label="Bowling" value={na(p.bowlingStyle)} />
            <Row label="Base price" value={money(p.basePrice)} />
            <Row label="IPL matches" value={`${p.iplExperience?.matches ?? 0} in ${p.iplExperience?.seasons ?? 0} seasons`} />
            <Row label="Rating" value={`${p.rating?.overall ?? 0} / 100`} />
          </div>
          <p className="mt-3 text-xs text-haze">IPL teams: {p.previousTeams?.length ? p.previousTeams.join(', ') : 'Not available'}</p>
        </div>
        <div className="space-y-5 overflow-x-auto">
          <section>
            <h3 className="font-display text-2xl text-gold">Batting, last three seasons</h3>
            <table className="mt-1 w-full min-w-[520px] text-sm">
              <thead className="text-left text-haze">
                <tr>
                  {['Season', 'M', 'Inns', 'Runs', 'Avg', 'SR', '50/100', 'HS', '4s/6s'].map((h) => (
                    <th key={h} className="py-1 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="num text-lg">
                {SEASONS.map((yr) => {
                  const s = p.stats?.seasons?.[yr];
                  if (!s) return (
                    <tr key={yr} className="border-t border-line/40 text-haze">
                      <td className="py-1">{yr}</td>
                      <td colSpan={8} className="font-body text-sm">Did not play</td>
                    </tr>
                  );
                  return (
                    <tr key={yr} className="border-t border-line/40">
                      <td className="py-1">{yr}</td>
                      <td>{s.matches}</td>
                      <td>{s.bat.innings}</td>
                      <td>{s.bat.runs}</td>
                      <td>{s.bat.average ?? '—'}</td>
                      <td>{s.bat.strikeRate ?? '—'}</td>
                      <td>{`${s.bat.fifties}/${s.bat.hundreds}`}</td>
                      <td>{s.bat.highest}</td>
                      <td>{`${s.bat.fours}/${s.bat.sixes}`}</td>
                    </tr>
                  );
                })}
                {career && (
                  <tr className="border-t border-gold/40 text-amber">
                    <td className="py-1 font-body text-sm">All IPL</td>
                    <td>{career.matches}</td>
                    <td>{career.bat.innings}</td>
                    <td>{career.bat.runs}</td>
                    <td>{career.bat.average ?? '—'}</td>
                    <td>{career.bat.strikeRate ?? '—'}</td>
                    <td>{`${career.bat.fifties}/${career.bat.hundreds}`}</td>
                    <td>{career.bat.highest}</td>
                    <td>{`${career.bat.fours}/${career.bat.sixes}`}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <section>
            <h3 className="font-display text-2xl text-gold">Bowling, last three seasons</h3>
            <table className="mt-1 w-full min-w-[520px] text-sm">
              <thead className="text-left text-haze">
                <tr>
                  {['Season', 'Inns', 'Overs', 'Wkts', 'Econ', 'Avg', 'SR', 'Best'].map((h) => (
                    <th key={h} className="py-1 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="num text-lg">
                {SEASONS.map((yr) => {
                  const s = p.stats?.seasons?.[yr];
                  if (!s || !s.bowl.balls)
                    return (
                      <tr key={yr} className="border-t border-line/40 text-haze">
                        <td className="py-1">{yr}</td>
                        <td colSpan={7} className="font-body text-sm">{s ? 'Did not bowl' : 'Did not play'}</td>
                      </tr>
                    );
                  return (
                    <tr key={yr} className="border-t border-line/40">
                      <td className="py-1">{yr}</td>
                      <td>{s.bowl.innings}</td>
                      <td>{s.bowl.overs}</td>
                      <td>{s.bowl.wickets}</td>
                      <td>{s.bowl.economy ?? '—'}</td>
                      <td>{s.bowl.average ?? '—'}</td>
                      <td>{s.bowl.strikeRate ?? '—'}</td>
                      <td>{s.bowl.best ?? '—'}</td>
                    </tr>
                  );
                })}
                {career && career.bowl.balls > 0 && (
                  <tr className="border-t border-gold/40 text-amber">
                    <td className="py-1 font-body text-sm">All IPL</td>
                    <td>{career.bowl.innings}</td>
                    <td>{career.bowl.overs}</td>
                    <td>{career.bowl.wickets}</td>
                    <td>{career.bowl.economy ?? '—'}</td>
                    <td>{career.bowl.average ?? '—'}</td>
                    <td>{career.bowl.strikeRate ?? '—'}</td>
                    <td>{career.bowl.best ?? '—'}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <p className="text-xs text-haze">
            Calculated from Cricsheet ball-by-ball IPL data. Fielding in the last three seasons:{' '}
            {SEASONS.reduce((n, y) => n + (p.stats?.seasons?.[y]?.field?.catches || 0), 0)} catches,{' '}
            {SEASONS.reduce((n, y) => n + (p.stats?.seasons?.[y]?.field?.stumpings || 0), 0)} stumpings.
          </p>
        </div>
      </div>
    </Modal>
  );
}
