import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { Button, Field, Wordmark } from '../components/ui.jsx';

export default function AuthPage({ mode }) {
  const { login } = useSession();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const [form, setForm] = useState({ username: '', password: '', displayName: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api(isRegister ? '/auth/register' : '/auth/login', { method: 'POST', body: form });
      login(data);
      nav(next, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const nextQ = params.get('next') ? `?next=${encodeURIComponent(next)}` : '';

  return (
    <div className="flex min-h-screen items-center justify-center p-5">
      <form onSubmit={submit} className="panel neon-edge w-full max-w-sm space-y-4 p-6">
        <Link to="/">
          <Wordmark />
        </Link>
        <h1 className="font-display text-4xl leading-none">{isRegister ? 'Create your manager account' : 'Log in'}</h1>
        {isRegister && <Field label="Your name in the room" value={form.displayName} onChange={set('displayName')} maxLength={30} placeholder="Harini" />}
        <Field label="Username" value={form.username} onChange={set('username')} autoComplete="username" required hint={isRegister ? '3-20 letters, numbers or _' : undefined} />
        <Field label="Password" type="password" value={form.password} onChange={set('password')} autoComplete={isRegister ? 'new-password' : 'current-password'} required hint={isRegister ? 'At least 6 characters' : undefined} />
        {error && <p className="text-sm text-alarm">{error}</p>}
        <Button variant="gold" className="w-full" disabled={busy}>
          {isRegister ? 'Create account' : 'Log in'}
        </Button>
        <p className="text-center text-sm text-haze">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <Link className="text-lilac underline" to={`/login${nextQ}`}>
                Log in
              </Link>
            </>
          ) : (
            <>
              No account yet?{' '}
              <Link className="text-lilac underline" to={`/register${nextQ}`}>
                Create one
              </Link>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
