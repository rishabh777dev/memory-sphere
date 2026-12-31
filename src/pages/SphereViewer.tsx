import { useState, useRef, useEffect, Suspense, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { PerspectiveCamera, useProgress, Html } from '@react-three/drei';
import * as FramerMotion from 'motion/react';
import { Camera, Loader2, ArrowLeft, RotateCcw, Info, Lock, X, HardDrive, Cloud, Copy, Check, ExternalLink } from 'lucide-react';

import { useHandTracking } from '../hooks/useHandTracking';
import { useDriveAuth } from '../hooks/useDriveAuth';
import { MemorySphere } from '../components/MemorySphere';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { sphereRepository } from '../services/sphereRepository';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTheme } from '../hooks/useTheme';
import type { Album, Photo } from '../types';

const { motion, AnimatePresence } = FramerMotion;

function Loader() {
  const { progress, active } = useProgress();
  if (!active) return null;
  return (
    <Html center>
      <div className="flex flex-col items-center gap-4 bg-art-bg/80 backdrop-blur-xl p-8 rounded-3xl border border-art-line shadow-2xl">
        <div className="relative w-20 h-20">
          <svg className="w-full h-full" viewBox="0 0 100 100">
            <circle className="text-art-text-dim/10" strokeWidth="8" stroke="currentColor" fill="transparent" r="40" cx="50" cy="50" />
            <circle
              className="text-art-accent transition-all duration-500"
              strokeWidth="8"
              strokeDasharray={251.2}
              strokeDashoffset={251.2 - (251.2 * progress) / 100}
              strokeLinecap="round"
              stroke="currentColor"
              fill="transparent"
              r="40" cx="50" cy="50"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center text-[12px] font-black text-art-text">{Math.round(progress)}%</div>
        </div>
        <span className="text-[12px] uppercase tracking-[0.3em] text-art-accent font-black">Spatial Loading</span>
      </div>
    </Html>
  );
}

export default function SphereViewer() {
  const { id: albumId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const { token: driveToken, isConfigured: isDriveConfigured, connect: connectDrive } = useDriveAuth();

  const [photosLoading, setPhotosLoading] = useState(true);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [album, setAlbum] = useState<Album | null>(null);
  const [loadError, setLoadError] = useState<'local-not-found' | 'drive-auth-required' | 'unavailable' | null>(null);
  const [sensitivity, setSensitivity] = useState(4);
  const [debugHands, setDebugHands] = useState(false);
  const [cameraStarted, setCameraStarted] = useState(false);
  const [webglSupported, setWebglSupported] = useState(true);
  const [gestureMode, setGestureMode] = useState<'idle' | 'rotate' | 'zoom'>('idle');
  const [invertControls, setInvertControls] = useState(true);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const trackedBlobUrlsRef = useRef<Set<string>>(new Set());

  const isLocal = album ? album.storage_type === 'local' : sphereRepository.isLocalId(albumId);
  const driveFolderUrl = sphereRepository.getDriveFolderUrl(album);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) setWebglSupported(false);
    } catch {
      setWebglSupported(false);
    }
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const { resultsRef, isCameraDenied } = useHandTracking(videoRef, cameraStarted);

  const revokeTrackedUrls = () => {
    for (const url of trackedBlobUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    trackedBlobUrlsRef.current.clear();
  };

  useEffect(() => {
    if (!isInfoModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsInfoModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isInfoModalOpen]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!albumId) return;
      setPhotosLoading(true);
      setLoadError(null);
      revokeTrackedUrls();

      try {
        const loaded = await sphereRepository.loadSphere(albumId, driveToken);
        if (cancelled) {
          if (loaded) sphereRepository.revokePhotoUrls(loaded.photos);
          return;
        }
        if (!loaded) {
          setLoadError(sphereRepository.isLocalId(albumId) ? 'local-not-found' : 'unavailable');
          return;
        }
        loaded.photos.forEach((p) => {
          if (p.image_url.startsWith('blob:')) trackedBlobUrlsRef.current.add(p.image_url);
        });
        setAlbum(loaded.album);
        setPhotos(loaded.photos);
      } catch (err) {
        console.error('Failed to load sphere:', err);
        if (cancelled) return;
        if (err instanceof Error && err.message === 'DRIVE_AUTH_REQUIRED') {
          setLoadError('drive-auth-required');
        } else {
          setLoadError(sphereRepository.isLocalId(albumId) ? 'local-not-found' : 'unavailable');
        }
      } finally {
        if (!cancelled) setPhotosLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      revokeTrackedUrls();
    };
  }, [albumId, driveToken]);

  const memories = useMemo(
    () =>
      photos.map((p) => ({
        id: p.id,
        url: p.image_url,
        title: p.title || 'Memory',
      })),
    [photos]
  );

  const copyFolderLink = async () => {
    if (!driveFolderUrl) return;
    try {
      await navigator.clipboard.writeText(driveFolderUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      console.warn('Clipboard copy failed');
    }
  };

  return (
    <div className="relative w-full h-screen bg-art-bg overflow-hidden font-sans text-art-text selection:bg-art-accent selection:text-white transition-colors duration-500 touch-none overscroll-none">
      <div
        className="absolute inset-0 z-0 opacity-100"
        style={{
          background:
            theme === 'light'
              ? 'radial-gradient(circle at center, #fff 0%, #F5F2ED 100%)'
              : 'radial-gradient(circle at center, #1D1D1B 0%, #000 100%)',
        }}
      >
        <ErrorBoundary
          fallbackTitle="3D View Error"
          fallbackMessage="A photo texture or WebGL context failed to load. Check image access or reload the sphere."
        >
          <Suspense fallback={null}>
            <Canvas gl={{ antialias: false }}>
              <PerspectiveCamera makeDefault position={[0, 0, 0.1]} fov={75} near={0.01} far={1000} />
              <ambientLight intensity={theme === 'light' ? 1.2 : 0.7} />
              <pointLight position={[5, 5, 5]} intensity={1.5} color={theme === 'light' ? '#fff' : '#E79A6B'} />
              <MemorySphere
                memories={memories}
                resultsRef={resultsRef}
                sensitivity={sensitivity}
                onGestureMode={setGestureMode}
                invertControls={invertControls}
              />
              <Loader />
            </Canvas>
          </Suspense>
        </ErrorBoundary>
      </div>

      <div className="absolute top-6 left-6 sm:top-10 sm:left-10 z-10 flex flex-col gap-6 pointer-events-none">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="pointer-events-auto flex items-center gap-3 px-6 py-3 warm-glass rounded-full text-[12px] uppercase tracking-[0.3em] text-art-text-dim hover:text-art-accent hover:scale-105 transition-all font-black shadow-sm"
        >
          <ArrowLeft size={14} /> <span className="hidden sm:inline">Vault</span>
        </button>
        <div className="flex items-center gap-2">
          <div className="text-xl sm:text-2xl font-black tracking-[0.2em] uppercase leading-tight text-art-text/80 hidden lg:block max-w-[200px] truncate">
            {album?.name || 'Spatial memories'}
          </div>
          {album && (
            <span
              className={`hidden lg:inline-flex items-center gap-1 text-[9px] uppercase px-2 py-0.5 rounded-full font-black border ${
                isLocal
                  ? 'bg-art-accent/10 text-art-accent border-art-accent/20'
                  : 'bg-[#4285F4]/10 text-[#4285F4] border-[#4285F4]/20'
              }`}
            >
              {isLocal ? <HardDrive size={10} /> : <Cloud size={10} />}
              {isLocal ? 'Local' : 'Drive'}
            </span>
          )}
        </div>
      </div>

      <div className="absolute top-6 right-6 sm:top-10 sm:right-10 z-10 flex flex-col items-end gap-3 pointer-events-none">
        <div className="flex gap-3 pointer-events-auto items-center">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setIsInfoModalOpen(true)}
            className="flex items-center gap-3 px-6 py-3 warm-glass rounded-full shadow-sm text-[12px] uppercase tracking-widest font-black text-art-text-dim hover:text-art-accent transition-all"
          >
            {isLocal ? <HardDrive size={12} /> : <Info size={12} />}
            <span className="hidden sm:inline">Storage Info</span>
          </button>
        </div>

        <div className="flex items-center gap-3 px-6 py-3 warm-glass rounded-full shadow-sm text-[12px] uppercase tracking-widest font-black">
          <div
            className={`w-2 h-2 rounded-full ${
              !cameraStarted
                ? 'bg-gray-300'
                : isCameraDenied
                  ? 'bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.4)]'
                  : 'bg-art-accent shadow-[0_0_10px_var(--art-accent)]'
            }`}
          />
          <span className={!cameraStarted ? 'text-art-text-dim/40' : isCameraDenied ? 'text-red-500' : 'text-art-accent'}>
            {cameraStarted ? (isCameraDenied ? 'Blocked' : 'Active') : 'Standby'}
          </span>
        </div>

        {cameraStarted && !isCameraDenied && gestureMode !== 'idle' && (
          <div className="flex items-center gap-3 px-6 py-3 bg-art-accent text-white rounded-full shadow-lg text-[12px] uppercase tracking-widest font-black">
            <RotateCcw size={12} className="animate-spin" />
            <span>{gestureMode === 'rotate' ? 'Manipulating' : 'Scaling'}</span>
          </div>
        )}
      </div>

      {/* Storage Info Modal */}
      <AnimatePresence>
        {isInfoModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setIsInfoModalOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Storage info"
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-art-bg border border-art-line p-8 sm:p-12 rounded-[3rem] max-w-md w-full shadow-2xl"
            >
              <div className="flex justify-between items-start mb-8">
                <div>
                  <h3 className="text-2xl font-black uppercase tracking-widest text-art-text">
                    {isLocal ? 'Local Storage' : 'Google Drive'}
                  </h3>
                  <p className="text-art-text-dim text-[11px] uppercase tracking-[0.2em] mt-2 font-bold opacity-60">
                    Zero-Backend Storage Info
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsInfoModalOpen(false)}
                  aria-label="Close modal"
                  className="p-3 hover:bg-art-text/5 rounded-full transition-all"
                >
                  <X size={20} className="text-art-text-dim" />
                </button>
              </div>

              {isLocal ? (
                <div className="space-y-6 text-center">
                  <div className="p-5 bg-art-accent/10 border border-art-accent/20 rounded-3xl inline-block text-art-accent">
                    <HardDrive size={36} className="mx-auto" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black uppercase tracking-wider text-art-text">100% Private Offline Sphere</h4>
                    <p className="text-[12px] text-art-text-dim mt-2 leading-relaxed">
                      Saved locally in your browser's IndexedDB. No servers or cloud accounts are involved.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 text-center">
                  <div className="p-5 bg-[#4285F4]/10 border border-[#4285F4]/20 rounded-3xl inline-block text-[#4285F4]">
                    <Cloud size={36} className="mx-auto" />
                  </div>
                  <p className="text-[12px] text-art-text-dim leading-relaxed">
                    Stored in your personal Google Drive folder with a <code className="font-mono">sphere.json</code> manifest. Share the Drive folder directly to manage access.
                  </p>
                  {driveFolderUrl && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => void copyFolderLink()}
                        className="w-full py-4 bg-art-text text-art-bg font-black uppercase tracking-[0.2em] text-[12px] rounded-2xl hover:bg-art-accent hover:text-white transition-all shadow-xl shadow-art-text/10 flex items-center justify-center gap-3"
                      >
                        {linkCopied ? <Check size={14} /> : <Copy size={14} />}
                        {linkCopied ? 'Copied Folder Link' : 'Copy Drive Folder Link'}
                      </button>
                      <a
                        href={driveFolderUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#4285F4] hover:underline"
                      >
                        Open in Google Drive <ExternalLink size={13} />
                      </a>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 w-[calc(100%-3rem)] max-w-2xl">
        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-8 px-6 sm:px-10 py-4 sm:py-6 warm-glass rounded-[2rem] sm:rounded-full shadow-lg">
          <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-start">
            <span className="text-[11px] uppercase tracking-[0.3em] text-art-text-dim font-black">Sens</span>
            <input
              type="range"
              min="0.5"
              max="10"
              step="0.1"
              aria-label="Sensitivity"
              value={sensitivity}
              onChange={(e) => setSensitivity(parseFloat(e.target.value))}
              className="w-full sm:w-32 accent-art-accent cursor-pointer h-1 bg-art-text/5 rounded-full appearance-none"
            />
          </div>

          <div className="w-px h-6 bg-art-line hidden sm:block" />

          <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-start">
            <span className="text-[11px] uppercase tracking-[0.3em] text-art-text-dim font-black">Mode</span>
            <button
              type="button"
              onClick={() => setInvertControls(!invertControls)}
              className="px-4 py-1.5 rounded-full border border-art-line text-[10px] font-black uppercase tracking-wider text-art-text hover:text-art-accent hover:border-art-accent transition-all"
            >
              {invertControls ? 'Look' : 'Drag'}
            </button>
          </div>

          <div className="w-px h-6 bg-art-line hidden sm:block" />

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end flex-1">
            <button
              type="button"
              onClick={() => setDebugHands(!debugHands)}
              className={`p-2 sm:p-2.5 rounded-full border border-art-line transition-all ${debugHands ? 'bg-art-accent text-white border-transparent' : 'text-art-text-dim hover:text-art-text'}`}
              title="Toggle Camera Preview"
              aria-label="Toggle camera preview"
              aria-pressed={debugHands}
            >
              <RotateCcw size={16} />
            </button>

            <button
              type="button"
              onClick={cameraStarted ? () => setCameraStarted(false) : () => setCameraStarted(true)}
              className={`flex-1 sm:flex-initial px-6 py-2.5 rounded-full text-[11px] uppercase tracking-widest transition-all font-black flex items-center justify-center gap-2 ${cameraStarted ? 'bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white border border-red-500/20' : 'bg-art-text text-art-bg hover:bg-art-accent hover:text-white'}`}
            >
              <Camera size={14} />
              <span>{cameraStarted ? 'Disconnect' : 'Connect Vision'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className={`fixed bottom-28 left-6 z-20 transition-all duration-300 pointer-events-none ${debugHands ? 'opacity-100 scale-100' : 'opacity-0 scale-95'}`}>
        <video ref={videoRef} className="w-48 h-36 object-cover rounded-3xl border border-art-line shadow-2xl scale-x-[-1]" playsInline muted />
      </div>

      {!webglSupported && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-art-bg/95 p-8 text-center">
          <div className="max-w-md space-y-4">
            <h2 className="text-2xl font-black uppercase tracking-widest text-red-500">Hardware Blocked</h2>
            <p className="text-sm text-art-text-dim">WebGL2 context initialization failed. Please enable hardware acceleration in your browser settings.</p>
          </div>
        </div>
      )}

      {!photosLoading && loadError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-art-bg/95 backdrop-blur-md p-6">
          <div className="max-w-md w-full p-8 warm-glass rounded-[2.5rem] text-center space-y-5 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-art-accent/10 text-art-accent flex items-center justify-center">
              {loadError === 'drive-auth-required' ? <Cloud size={26} /> : <Lock size={26} />}
            </div>
            <h2 className="text-xl font-black uppercase tracking-[0.2em]">
              {loadError === 'local-not-found'
                ? 'Sphere Not Found'
                : loadError === 'drive-auth-required'
                  ? 'Connect Google Drive'
                  : 'Sphere Unavailable'}
            </h2>
            <p className="text-sm text-art-text-dim leading-relaxed">
              {loadError === 'local-not-found'
                ? 'This local sphere only exists on the device and browser where it was created.'
                : loadError === 'drive-auth-required'
                  ? 'Connect your Google Drive account to load this sphere and its photos.'
                  : 'This sphere could not be loaded. Check that it still exists in your Google Drive.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="px-6 py-3 rounded-full warm-glass text-[11px] font-black uppercase tracking-widest text-art-text hover:text-art-accent transition-all"
              >
                Vault
              </button>
              {loadError === 'drive-auth-required' && isDriveConfigured && (
                <button
                  type="button"
                  onClick={() => connectDrive()}
                  className="px-6 py-3 rounded-full bg-[#4285F4] text-white text-[11px] font-black uppercase tracking-widest hover:bg-[#3367D6] transition-all"
                >
                  Connect Drive
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {photosLoading && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-art-bg/80 backdrop-blur-md">
          <Loader2 className="w-12 h-12 animate-spin text-art-accent" />
        </div>
      )}
    </div>
  );
}
