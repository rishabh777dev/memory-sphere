import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedbackProvider } from './components/FeedbackProvider';
import { DriveAuthProvider } from './hooks/useDriveAuth';
import { ThemeProvider } from './hooks/useTheme';

const Landing = lazy(() => import('./pages/Landing'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SphereViewer = lazy(() => import('./pages/SphereViewer'));

function RouteLoader() {
  return (
    <div className="min-h-screen bg-art-bg flex items-center justify-center">
      <Loader2 className="animate-spin text-art-accent w-10 h-10" />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary fullScreen>
      <ThemeProvider>
        <FeedbackProvider>
          <DriveAuthProvider>
            <Router>
              <Suspense fallback={<RouteLoader />}>
                <Routes>
                  <Route path="/" element={<Landing />} />
                  <Route path="/auth" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/sphere/:id" element={<SphereViewer />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </Router>
          </DriveAuthProvider>
        </FeedbackProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
