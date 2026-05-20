import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export default function AuthCallback() {
  const navigate = useNavigate();
  const { refresh } = useAuth();

  useEffect(() => {
    refresh().then(() => navigate('/', { replace: true }));
  }, [navigate, refresh]);

  return (
    <div className="flex h-screen items-center justify-center text-muted">
      <span className="animate-pulse">Signing you in…</span>
    </div>
  );
}
