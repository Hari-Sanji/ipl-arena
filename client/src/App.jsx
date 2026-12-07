import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from './lib/session.jsx';
import { Spinner } from './components/ui.jsx';
import Landing from './pages/Landing.jsx';
import AuthPage from './pages/AuthPage.jsx';
import AdminLogin from './pages/AdminLogin.jsx';
import RoomPage from './pages/RoomPage.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import AdminHistory from './pages/AdminHistory.jsx';

function RequireUser({ children, admin }) {
  const { user, checking } = useSession();
  const loc = useLocation();
  if (checking) return <Spinner label="Checking your login" />;
  if (!user) return <Navigate to={admin ? '/admin/login' : `/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/admin/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/room/:code"
        element={
          <RequireUser>
            <RoomPage />
          </RequireUser>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireUser admin>
            <AdminDashboard />
          </RequireUser>
        }
      />
      <Route
        path="/admin/history/:id"
        element={
          <RequireUser admin>
            <AdminHistory />
          </RequireUser>
        }
      />
      <Route
        path="*"
        element={
          <div className="p-10 text-center">
            <p className="font-display text-5xl">Page not found</p>
            <a href="/" className="mt-4 inline-block text-lilac underline">
              Go to the home page
            </a>
          </div>
        }
      />
    </Routes>
  );
}
