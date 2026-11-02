import { useState, useRef, useEffect, Suspense, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { PerspectiveCamera, useProgress, Html } from '@react-three/drei';
import * as FramerMotion from 'motion/react';
import { Camera, Loader2, ArrowLeft, RotateCcw, Share2, Globe, Lock, X, HardDrive } from 'lucide-react';

import { useHandTracking } from '../hooks/useHandTracking';
import { MemorySphere } from '../components/MemorySphere';
import { photoService, albumService, type Photo, type Album } from '../services/supabase';
import { localSphereService } from '../services/localStorage';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTheme } from '../hooks/useTheme';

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
  
  const [photosLoading, setPhotosLoading] = useState(true);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [album, setAlbum] = useState<Album | null>(null);
  const [sensitivity, setSensitivity] = useState(4);
  const [debugHands, setDebugHands] = useState(false);
  const [cameraStarted, setCameraStarted] = useState(false);
  const [webglSupported, setWebglSupported] = useState(true);
  const [gestureMode, setGestureMode] = useState<'idle' | 'rotate' | 'zoom'>('idle');
  const [invertControls, setInvertControls] = useState(true);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  const isLocal = album?.storage_type === 'local' || localSphereService.isLocalId(albumId);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) setWebglSupported(false);
    } catch (e) {
      setWebglSupported(false);
    }
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const { resultsRef, isCameraDenied } = useHandTracking(videoRef, cameraStarted);

  const requestCamera = () => setCameraStarted(true);

  useEffect(() => {
    async function load() {
      if (!albumId) return;
      setPhotosLoading(true);

      // 1. Check if Local IndexedDB Album
      if (localSphereService.isLocalId(albumId)) {
        try {
          const [localPhotos, localAlbum] = await Promise.all([
            localSphereService.getPhotos(albumId),
            localSphereService.getAlbum(albumId),
          ]);
          setPhotos(localPhotos);
          setAlbum(localAlbum);
        } catch (err) {
          console.error('Failed to load local sphere:', err);
        } finally {
          setPhotosLoading(false);
        }
        return;
      }

      // 2. Otherwise load from Supabase Cloud
      try {
        const [photoData, albumData] = await Promise.all([
          photoService.fetchPhotos(albumId),
          albumService.fetchAlbum(albumId)
        ]);
        setPhotos(photoData);
        setAlbum(albumData);
      } catch (err) {
        console.error('Fetch failed', err);
        try {
          const publicAlbum = await albumService.fetchPublicAlbum(albumId);
          const publicPhotos = await photoService.fetchPhotos(albumId);
          setAlbum(publicAlbum);
          setPhotos(publicPhotos);
        } catch (e) {
          console.error('Public fetch also failed', e);
        }
      } finally {
        setPhotosLoading(false);
      }
    }
    load();
  }, [albumId]);

  const memories = useMemo(() => photos.map(p => ({
    id: p.id,
    url: p.image_url,
    title: p.title || 'Memory'
  })), [photos]);

  const togglePublic = async () => {
    if (!album || isLocal) return;
    try {
      await albumService.updateAlbum(album.id, { is_public: !album.is_public });
      setAlbum({ ...album, is_public: !album.is_public });
    } catch (err) {
      console.error('Share toggle failed', err);
      alert('Failed to update sharing settings. Please ensure your Supabase "albums" table has an "is_public" boolean column.');
    }
  };

  const copyShareLink = () => {
    navigator.clipboard.writeText(window.location.href);
    alert('Public link copied to clipboard.');
  };

  return (
    <div className="relative w-full h-screen bg-art-bg overflow-hidden font-sans text-art-text selection:bg-art-accent selection:text-white transition-colors duration-500 touch-none overscroll-none">
      
      <div className="absolute inset-0 z-0 opacity-100" style={{ background: theme === 'light' ? 'radial-gradient(circle_at_center,#fff_0%,#F5F2ED_100%)' : 'radial-gradient(circle_at_center,#1D1D1B_0%,#000_100%)' }}>
        <Suspense fallback={null}>
          <Canvas gl={{ antialias: false }}>
            <PerspectiveCamera makeDefault position={[0, 0, 0.1]} fov={75} near={0.01} far={1000} />
            <ambientLight intensity={theme === 'light' ? 1.2 : 0.7} />
            <pointLight position={[5, 5, 5]} intensity={1.5} color={theme === 'light' ? '#fff' : '#E79A6B'} />
            <MemorySphere memories={memories} resultsRef={resultsRef} sensitivity={sensitivity} onGestureMode={setGestureMode} invertControls={invertControls} />
            <Loader />
          </Canvas>
        </Suspense>
      </div>

      <div className="absolute top-6 left-6 sm:top-10 sm:left-10 z-10 flex flex-col gap-6 pointer-events-none">
        <button 
          onClick={() => navigate('/dashboard')} 
          className="pointer-events-auto flex items-center gap-3 px-6 py-3 warm-glass rounded-full text-[12px] uppercase tracking-[0.3em] text-art-text-dim hover:text-art-accent hover:scale-105 transition-all font-black shadow-sm"
        >
          <ArrowLeft size={14} /> <span className="hidden sm:inline">Vault</span>
        </button>
        <div className="flex items-center gap-2">
          <div className="text-xl sm:text-2xl font-black tracking-[0.2em] uppercase leading-tight text-art-text/80 hidden lg:block max-w-[200px] truncate">
            {album?.name || 'Spatial memories'}
          </div>
          {isLocal && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[9px] uppercase px-2 py-0.5 rounded-full font-black bg-art-accent/10 text-art-accent border border-art-accent/20">
              <HardDrive size={10} /> Local
            </span>
          )}
        </div>
      </div>

      <div className="absolute top-6 right-6 sm:top-10 sm:right-10 z-10 flex flex-col items-end gap-3 pointer-events-none">
        <div className="flex gap-3 pointer-events-auto items-center">
          <ThemeToggle />
          <button 
            onClick={() => setIsShareModalOpen(true)}
            className="flex items-center gap-3 px-6 py-3 warm-glass rounded-full shadow-sm text-[12px] uppercase tracking-widest font-black text-art-text-dim hover:text-art-accent transition-all"
          >
            {isLocal ? <HardDrive size={12} /> : <Share2 size={12} />}
            <span className="hidden sm:inline">{isLocal ? 'Storage Info' : 'Share Sphere'}</span>
          </button>
        </div>
        
        <div className="flex items-center gap-3 px-6 py-3 warm-glass rounded-full shadow-sm text-[12px] uppercase tracking-widest font-black">
          <div className={`w-2 h-2 rounded-full ${!cameraStarted ? 'bg-gray-300' : isCameraDenied ? 'bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.4)]' : 'bg-art-accent shadow-[0_0_10px_var(--art-accent)]'}`}></div>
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

      {/* Share / Storage Info Modal */}
      <AnimatePresence>
        {isShareModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setIsShareModalOpen(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-art-bg border border-art-line p-8 sm:p-12 rounded-[3rem] max-w-md w-full shadow-2xl"
            >
              <div className="flex justify-between items-start mb-8">
                <div>
                  <h3 className="text-2xl font-black uppercase tracking-widest text-art-text">
                    {isLocal ? 'Local Storage' : 'Share Vault'}
                  </h3>
                  <p className="text-art-text-dim text-[11px] uppercase tracking-[0.2em] mt-2 font-bold opacity-60">
                    {isLocal ? 'Device Storage Info' : 'Manage Access Privileges'}
                  </p>
                </div>
                <button onClick={() => setIsShareModalOpen(false)} className="p-3 hover:bg-white/10 rounded-full transition-all">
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
                      This sphere is saved securely in your browser's IndexedDB. No external servers or Google Drive accounts are involved.
                    </p>
                  </div>
                  <div className="p-4 warm-glass rounded-2xl border border-art-line text-[11px] text-art-text-dim text-left">
                    <span className="font-bold text-art-text block mb-1">To share online:</span>
                    Create a Google Drive or Cloud sphere from your Vault dashboard.
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-6 bg-white/50 rounded-[2rem] border border-art-line shadow-sm">
                    <div className="flex items-center gap-4">
                      <div className={`p-3 rounded-2xl ${album?.is_public ? 'bg-art-accent/10 text-art-accent' : 'bg-gray-100 text-gray-400'}`}>
                        {album?.is_public ? <Globe size={20} /> : <Lock size={20} />}
                      </div>
                      <div>
                        <p className="text-xs font-black uppercase tracking-wider">{album?.is_public ? 'Public' : 'Private'}</p>
                        <p className="text-[11px] text-art-text-dim font-bold mt-1">{album?.is_public ? 'Linked Access' : 'Owner Only'}</p>
                      </div>
                    </div>
                    <button 
                      onClick={togglePublic}
                      className={`px-6 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${album?.is_public ? 'bg-red-50 text-red-500 hover:bg-red-500 hover:text-white' : 'bg-art-accent/10 text-art-accent hover:bg-art-accent hover:text-white'}`}
                    >
                      {album?.is_public ? 'Disable' : 'Enable'}
                    </button>
                  </div>

                  {album?.is_public && (
                    <button 
                      onClick={copyShareLink}
                      className="w-full py-5 bg-art-text text-art-bg font-black uppercase tracking-[0.2em] text-[12px] rounded-2xl hover:bg-art-accent hover:text-white transition-all shadow-xl shadow-art-text/10 flex items-center justify-center gap-3"
                    >
                      <Share2 size={14} /> Copy Public URI
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 w-[calc(100%-3rem)] max-w-2xl">
        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-8 px-6 sm:px-10 py-4 sm:py-6 warm-glass rounded-[2rem] sm:rounded-full shadow-lg border-white/80">
          <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-start">
            <span className="text-[11px] uppercase tracking-[0.3em] text-art-text-dim font-black">Sens</span>
            <input 
              type="range" min="0.5" max="10" step="0.1" 
              value={sensitivity} onChange={(e) => setSensitivity(parseFloat(e.target.value))} 
              className="w-full sm:w-32 accent-art-accent cursor-pointer h-1 bg-art-text/5 rounded-full appearance-none" 
            />
          </div>

          <div className="w-px h-6 bg-art-line hidden sm:block"></div>

          <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-start">
            <span className="text-[11px] uppercase tracking-[0.3em] text-art-text-dim font-black">Mode</span>
            <button 
              onClick={() => setInvertControls(!invertControls)}
              className="px-4 py-1.5 rounded-full border border-art-line text-[10px] font-black uppercase tracking-wider text-art-text hover:text-art-accent hover:border-art-accent transition-all"
            >
              {invertControls ? 'Look' : 'Drag'}
            </button>
          </div>

          <div className="w-px h-6 bg-art-line hidden sm:block"></div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end flex-1">
            <button 
              onClick={() => setDebugHands(!debugHands)} 
              className={`p-2 sm:p-2.5 rounded-full border border-art-line transition-all ${debugHands ? 'bg-art-accent text-white border-transparent' : 'text-art-text-dim hover:text-art-text'}`}
              title="Toggle Vision Mesh"
            >
              <RotateCcw size={16} />
            </button>

            <button 
              onClick={cameraStarted ? () => setCameraStarted(false) : requestCamera} 
              className={`flex-1 sm:flex-initial px-6 py-2.5 rounded-full text-[11px] uppercase tracking-widest transition-all font-black flex items-center justify-center gap-2 ${cameraStarted ? 'bg-red-50 text-red-500 hover:bg-red-500 hover:text-white border border-red-200' : 'bg-art-text text-art-bg hover:bg-art-accent hover:text-white'}`}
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

      {photosLoading && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-art-bg/80 backdrop-blur-md">
          <Loader2 className="w-12 h-12 animate-spin text-art-accent" />
        </div>
      )}
    </div>
  );
}
