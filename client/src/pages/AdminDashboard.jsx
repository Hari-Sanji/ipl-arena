import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, downloadFile } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { money, dateTime, na } from '../lib/format.js';
import TopBar from '../components/TopBar.jsx';
import { Button, Field, Modal, PlayerAvatar, RolePill, Select, TeamBadge, Toast } from '../components/ui.jsx';
import PlayerProfile from '../components/PlayerProfile.jsx';

export default function AdminDashboard() {
  const [tab, setTab] = useState('rooms');
  const [toast, setToast] = useState({ msg: '', tone: 'alarm' });
  const notify = useCallback((msg, tone = 'alarm') => setToast({ msg, tone }), []);
  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-[1300px] px-4 py-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-6xl leading-none">Auctioneer dashboard</h1>
          <nav className="flex gap-1 rounded bg-navy p-1" role="tablist">
            {[
              ['rooms', 'Auction rooms'],
              ['players', 'Player database'],
              ['history', 'Past auctions'],
            ].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded px-4 py-2 text-sm font-semibold ${tab === id ? 'bg-gold text-night' : 'text-haze hover:text-chalk'}`}>
                {label}
              </button>
            ))}
          </nav>
        </div>
        {tab === 'rooms' && <Rooms notify={notify} />}
        {tab === 'players' && <Players notify={notify} />}
        {tab === 'history' && <History notify={notify} />}
      </main>
      <Toast message={toast.msg} tone={toast.tone} onDone={() => setToast({ msg: '' })} />
    </div>
  );
}

function Rooms({ notify }) {
  const nav = useNavigate();
  const [rooms, setRooms] = useState(null);
  const [name, setName] = useState('');
  const [timer, setTimer] = useState(10);
  const [del, setDel] = useState(null);
  const load = useCallback(() => api('/admin/rooms').then((d) => setRooms(d.rooms)).catch((e) => notify(e.message)), [notify]);
  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function create(e) {
    e.preventDefault();
    try {
      const { code } = await api('/admin/rooms', { method: 'POST', body: { name: name || 'IPL Auction', config: { timerSeconds: timer } } });
      nav(`/room/${code}`);
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <form onSubmit={create} className="panel neon-edge h-fit space-y-4 p-5">
        <h2 className="font-display text-3xl leading-none">Create a room</h2>
        <Field label="Room name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Friday night mega auction" maxLength={50} />
        <div>
          <span className="mb-1 block text-sm font-medium text-haze">Countdown per bid</span>
          <div className="flex overflow-hidden rounded border border-line">
            {[6, 10].map((s) => (
              <button type="button" key={s} onClick={() => setTimer(s)} className={`num flex-1 pt-1 text-2xl ${timer === s ? 'bg-gold text-night' : 'text-haze'}`} aria-pressed={timer === s}>
                {s} sec
              </button>
            ))}
          </div>
        </div>
        <Button variant="gold" className="w-full">
          Create room and open lobby
        </Button>
        <p className="text-xs text-haze">You can change purse, squad limits, increments and set order in the lobby before starting.</p>
      </form>

      <div className="panel p-5">
        <h2 className="mb-3 font-display text-3xl leading-none">Your rooms</h2>
        {!rooms && <p className="text-haze">Loading rooms…</p>}
        {rooms?.length === 0 && <p className="text-haze">No rooms yet. Create one to get started.</p>}
        <ul className="divide-y divide-line/50">
          {rooms?.map((r) => (
            <li key={r.code} className="flex flex-wrap items-center gap-3 py-3">
              <span className="num w-24 text-3xl leading-none tracking-wider text-gold">{r.code}</span>
              <div className="min-w-[10rem] flex-1">
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-haze">
                  {r.status === 'lobby' ? 'In lobby' : r.status === 'live' ? 'Auction live' : 'Completed'}, {r.participants} joined, {r.online} online. Created {dateTime(r.createdAt)}
                </p>
              </div>
              <div className="flex gap-1">
                {r.teams.map((t) => (
                  <TeamBadge key={t} code={t} size={24} />
                ))}
              </div>
              <div className="flex gap-2">
                <Link to={`/room/${r.code}`} className="rounded bg-volt px-3 py-1.5 text-sm font-semibold">
                  {r.status === 'completed' ? 'View results' : 'Open'}
                </Link>
                <Button size="sm" variant="danger" onClick={() => setDel(r)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <Modal open={!!del} onClose={() => setDel(null)} title={`Delete room ${del?.code}?`}>
        <p className="text-haze">Everyone in the room is disconnected. Completed auctions stay in Past auctions.</p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await api(`/admin/rooms/${del.code}`, { method: 'DELETE' });
                setDel(null);
                load();
              } catch (e) {
                notify(e.message);
              }
            }}
          >
            Delete room
          </Button>
          <Button onClick={() => setDel(null)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}

const ROLE_OPTIONS = [
  ['BAT', 'Batsman'],
  ['BOWL', 'Bowler'],
  ['AR', 'All-rounder'],
  ['WK', 'Wicketkeeper'],
];
const BASE = [20, 30, 40, 50, 75, 100, 125, 150, 200];

function Players({ notify }) {
  const { players, loadPlayers } = useSession();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [cat, setCat] = useState('');
  const [edit, setEdit] = useState(null);
  const [profile, setProfile] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const list = useMemo(
    () =>
      [...(players?.values() || [])]
        .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) && (!role || p.roleCode === role) && (!cat || p.category === cat))
        .sort((a, b) => b.rating.overall - a.rating.overall),
    [players, q, role, cat],
  );

  async function save(p) {
    try {
      if (p.id) await api(`/admin/players/${p.id}`, { method: 'PUT', body: p });
      else await api('/admin/players', { method: 'POST', body: p });
      await loadPlayers(true);
      setEdit(null);
      notify('Player saved.', 'ok');
    } catch (e) {
      notify(e.message);
    }
  }
  async function remove(p) {
    try {
      await api(`/admin/players/${p.id}`, { method: 'DELETE' });
      await loadPlayers(true);
      setEdit(null);
      notify('Player removed.', 'ok');
    } catch (e) {
      notify(e.message);
    }
  }

  return (
    <div className="panel p-5">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Player name" className="min-w-[14rem] flex-1" />
        <Select label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option>
          {ROLE_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          <option>Capped Indian</option>
          <option>Uncapped Indian</option>
          <option>Overseas</option>
        </Select>
        <Button variant="volt" onClick={() => setEdit({ name: '', nationality: 'India', capped: false, roleCode: 'BAT', basePrice: 30 })}>
          Add player
        </Button>
        <Button onClick={() => setImportOpen(true)}>Import JSON</Button>
        <Button variant="danger" onClick={() => setResetOpen(true)}>
          Reset to bundled data
        </Button>
      </div>
      <p className="mb-3 text-sm text-haze">
        {list.length} players. Statistics come from Cricsheet match data and cannot be edited; you can change bio details and base prices.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-haze">
            <tr>
              <th className="py-2">Player</th>
              <th>Role</th>
              <th>Category</th>
              <th>Age</th>
              <th>IPL matches</th>
              <th>Rating</th>
              <th>Base price</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 400).map((p) => (
              <tr key={p.id} className="border-t border-line/40">
                <td className="py-1.5">
                  <button className="flex items-center gap-2 text-left hover:underline" onClick={() => setProfile(p)}>
                    <PlayerAvatar player={p} size={30} />
                    {p.name}
                  </button>
                </td>
                <td>
                  <RolePill roleCode={p.roleCode}>{p.role}</RolePill>
                </td>
                <td className="text-haze">{p.category}</td>
                <td>{na(p.age)}</td>
                <td className="num text-lg">{p.iplExperience?.matches ?? 0}</td>
                <td className="num text-lg">{p.rating.overall}</td>
                <td className="num text-lg text-gold">{money(p.basePrice)}</td>
                <td>
                  <button className="text-lilac underline" onClick={() => setEdit(p)}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <EditPlayer player={edit} onClose={() => setEdit(null)} onSave={save} onDelete={remove} />
      <PlayerProfile player={profile} onClose={() => setProfile(null)} />
      <ImportPlayers open={importOpen} onClose={() => setImportOpen(false)} notify={notify} reload={() => loadPlayers(true)} />
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset the player database?">
        <p className="text-haze">This replaces every player, including your edits and added players, with the bundled Cricsheet-based database.</p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="danger"
            onClick={async () => {
              try {
                await api('/admin/players/reset', { method: 'POST' });
                await loadPlayers(true);
                setResetOpen(false);
                notify('Player database reset.', 'ok');
              } catch (e) {
                notify(e.message);
              }
            }}
          >
            Reset players
          </Button>
          <Button onClick={() => setResetOpen(false)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}

function EditPlayer({ player, onClose, onSave, onDelete }) {
  const [p, setP] = useState(player);
  useEffect(() => setP(player), [player]);
  if (!p) return null;
  const set = (k) => (e) => setP({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <Modal open={!!player} onClose={onClose} title={p.id ? `Edit ${player.name}` : 'Add a player'}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...p, basePrice: Number(p.basePrice) });
        }}
      >
        <Field label="Full name" value={p.name || ''} onChange={set('name')} required className="sm:col-span-2" />
        <Field label="Nationality" value={p.nationality || ''} onChange={set('nationality')} />
        <Field label="Date of birth" type="date" value={p.dateOfBirth || ''} onChange={set('dateOfBirth')} />
        <Select label="Role" value={p.roleCode} onChange={set('roleCode')}>
          {ROLE_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select label="Base price" value={p.basePrice} onChange={set('basePrice')}>
          {BASE.map((v) => (
            <option key={v} value={v}>
              {money(v)}
            </option>
          ))}
        </Select>
        <Field label="Batting style" value={p.battingStyle || ''} onChange={set('battingStyle')} placeholder="Right-hand bat" />
        <Field label="Bowling style" value={p.bowlingStyle || ''} onChange={set('bowlingStyle')} placeholder="Right-arm off-break" />
        <Select label="Bowling type" value={p.bowlingType || ''} onChange={set('bowlingType')}>
          <option value="">Does not bowl</option>
          <option value="pace">Pace</option>
          <option value="spin">Spin</option>
        </Select>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={!!p.capped} onChange={set('capped')} className="h-4 w-4 accent-[#FFB21A]" /> Has played international cricket
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button variant="gold">Save player</Button>
          {p.id && (
            <Button type="button" variant="danger" onClick={() => onDelete(p)}>
              Remove player
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}

function ImportPlayers({ open, onClose, notify, reload }) {
  const [text, setText] = useState('');
  async function submit() {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.players;
      const r = await api('/admin/players/import', { method: 'POST', body: { players: list } });
      await reload();
      notify(`Imported: ${r.created} added, ${r.updated} updated.`, 'ok');
      onClose();
    } catch (e) {
      notify(e instanceof SyntaxError ? 'That is not valid JSON.' : e.message);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Import players from JSON" wide>
      <p className="mb-2 text-sm text-haze">
        Paste a JSON list. Each item needs a name and can include nationality, roleCode (BAT, BOWL, AR, WK), battingStyle, bowlingStyle, bowlingType (pace or spin), dateOfBirth,
        capped and basePrice (lakh). Items with an existing id update that player. Imported players have no statistics until they appear in match data.
      </p>
      <input
        type="file"
        accept="application/json"
        className="mb-2 text-sm"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setText(await f.text());
        }}
      />
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} className="w-full rounded border border-line bg-night p-3 font-mono text-xs" placeholder='[{"name": "New Player", "roleCode": "BOWL", "bowlingType": "pace", "basePrice": 30}]' />
      <Button variant="gold" className="mt-3" onClick={submit} disabled={!text.trim()}>
        Import players
      </Button>
    </Modal>
  );
}

function History({ notify }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    api('/admin/history')
      .then((d) => setList(d.auctions))
      .catch((e) => notify(e.message));
  }, [notify]);
  if (!list) return <p className="text-haze">Loading past auctions…</p>;
  if (!list.length) return <p className="panel p-6 text-haze">No completed auctions yet. They appear here as soon as an auction is completed.</p>;
  return (
    <div className="panel p-5">
      <ul className="divide-y divide-line/50">
        {list.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center gap-4 py-3">
            <div className="min-w-[12rem] flex-1">
              <p className="font-semibold">{h.roomName}</p>
              <p className="text-xs text-haze">
                Room {h.roomCode}, completed {dateTime(h.completedAt)}. {h.sold} sold, {h.unsold} unsold, {h.totalBids} bids, {money(h.spent)} spent.
              </p>
            </div>
            <div className="flex items-center gap-1">
              {h.teams.map((t) => (
                <TeamBadge key={t} code={t} size={26} ring={t === h.winner} />
              ))}
            </div>
            <div className="flex gap-2">
              <Link to={`/admin/history/${encodeURIComponent(h.id)}`} className="rounded bg-volt px-3 py-1.5 text-sm font-semibold">
                Open results
              </Link>
              <Button size="sm" onClick={() => downloadFile(`/admin/history/${encodeURIComponent(h.id)}/export.xlsx`, `IPL-ARENA-${h.roomCode}-results.xlsx`).catch((e) => notify(e.message))}>
                Excel
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
