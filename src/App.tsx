import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import SphereViewer from './pages/SphereViewer';
import Auth from './pages/Auth';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { useKeepAlive } from './hooks/useKeepAlive';

// Blocks unauthenticated access while allowing guest/local storage users
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, user, isGuest, loading } = useAuth();

  // Still loading — render nothing to avoid flash
  if (loading) return null;

  return (session || isGuest || user) ? <>{children}</> : <Navigate to="/auth" replace />;
}

export default function App() {
  // Automatically pings Supabase on mount and every 10 minutes in the background
  useKeepAlive(10);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'placeholder-client-id';

  return (
    <GoogleOAuthProvider clientId={clientId}>
      <ThemeProvider>
        <AuthProvider>
          <Router>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
              <Route path="/sphere/:id" element={<ProtectedRoute><SphereViewer /></ProtectedRoute>} />
            </Routes>
          </Router>
        </AuthProvider>
      </ThemeProvider>
    </GoogleOAuthProvider>
  );
}
