import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import TopBar from '../components/TopBar.jsx';
import ResultsView from '../components/ResultsView.jsx';
import { Spinner } from '../components/ui.jsx';

export default function AdminHistory() {
  const { id } = useParams();
  const [h, setH] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/admin/history/${encodeURIComponent(id)}`)
      .then((d) => setH(d.history))
      .catch((e) => setError(e.message));
  }, [id]);
  return (
    <div className="min-h-screen">
      <TopBar>
        <Link to="/admin" className="rounded border border-gold/60 px-3 py-1.5 text-sm text-gold">
          Back to dashboard
        </Link>
      </TopBar>
      {error && <p className="p-10 text-center text-alarm">{error}</p>}
      {!h && !error && <Spinner label="Loading auction" />}
      {h && <ResultsView history={h} downloadPath={`/admin/history/${encodeURIComponent(h._id)}/export.xlsx`} />}
    </div>
  );
}
