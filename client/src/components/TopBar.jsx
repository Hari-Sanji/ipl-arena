import { Link, useNavigate } from 'react-router-dom';
import { useSession } from '../lib/session.jsx';
import { Wordmark } from './ui.jsx';

export default function TopBar({ children }) {
  const { user, logout } = useSession();
  const nav = useNavigate();
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-night/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-2.5">
        <Link to={user?.role === 'admin' ? '/admin' : '/'} aria-label="IPL ARENA home" className="shrink-0">
          <Wordmark />
        </Link>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {children}
          {user && (
            <span className="hidden text-sm text-haze sm:inline">
              {user.role === 'admin' ? 'Admin' : user.name}
            </span>
          )}
          {user && (
            <button
              className="text-sm text-haze underline-offset-4 hover:text-chalk hover:underline"
              onClick={() => {
                logout();
                nav('/');
              }}
            >
              Log out
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
