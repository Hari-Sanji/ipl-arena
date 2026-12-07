import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { Button, Field, Wordmark } from '../components/ui.jsx';

export default function AdminLogin() {
  const { login } = useSession();
  const nav = useNavigate();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      login(await api('/auth/admin/login', { method: 'POST', body: form }));
      nav('/admin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-5">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-4 border-gold/50 p-6 shadow-gold">
        <Link to="/">
          <Wordmark />
        </Link>
        <h1 className="font-display text-4xl leading-none text-gold">Auctioneer login</h1>
        <p className="text-sm text-haze">This is the single admin account that runs every auction. Team managers log in from the home page.</p>
        <Field label="Admin username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="username" required />
        <Field label="Admin password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required />
        {error && <p className="text-sm text-alarm">{error}</p>}
        <Button variant="gold" className="w-full" disabled={busy}>
          Log in as admin
        </Button>
      </form>
    </div>
  );
}
