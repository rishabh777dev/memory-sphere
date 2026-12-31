import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ArrowRight, Loader2, Pencil, Check, X, Trash2, Cloud, HardDrive, LogOut } from 'lucide-react';
import * as FramerMotion from 'motion/react';
import type { Album } from '../types';
import { useDriveAuth } from '../hooks/useDriveAuth';
import { useFeedback } from '../components/FeedbackProvider';
import { sphereRepository } from '../services/sphereRepository';
import { ThemeToggle } from '../components/ThemeToggle';
import { SpatialBackground } from '../components/SpatialBackground';

const SphereManageModal = lazy(() =>
  import('../components/SphereManageModal').then((m) => ({ default: m.SphereManageModal }))
);

const { motion, AnimatePresence } = FramerMotion;

export default function Dashboard() {
  const { token: driveToken, isConfigured: isDriveConfigured, isConnected: isDriveConnected, connect: connectDrive, disconnect: disconnectDrive } = useDriveAuth();
  const { toast, confirm } = useFeedback();

  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [managingAlbum, setManagingAlbum] = useState<Album | null>(null);

  const fetchAlbums = useCallback(async () => {
    setLoading(true);
    try {
      const { albums: loaded, driveError } = await sphereRepository.listAlbums(driveToken);
      setAlbums(loaded);
      if (driveError) {
        toast(driveError, 'error');
      }
    } catch (err) {
      console.error('Fetch error:', err);
      toast('Could not load spheres from browser storage.', 'error');
    } finally {
      setLoading(false);
    }
  }, [driveToken, toast]);

  useEffect(() => {
    void fetchAlbums();
  }, [fetchAlbums]);

  useEffect(() => {
    if (!showCreateModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreateModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCreateModal]);

  const createLocalSphere = async () => {
    setIsCreating(true);
    setShowCreateModal(false);
    const localCount = albums.filter((a) => a.storage_type === 'local').length;
    const newName = `Local Sphere #${localCount + 1}`;

    try {
      const newAlbum = await sphereRepository.createLocalAlbum(newName);
      setAlbums((prev) => [newAlbum, ...prev]);
      setManagingAlbum(newAlbum);
    } catch (err: unknown) {
      console.error('Failed to create local album:', err);
      const msg = err instanceof Error ? err.message : 'Could not save to browser storage.';
      toast(`Local Storage Error: ${msg}`, 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const runCreateDriveSphere = async (accessToken: string) => {
    setIsCreating(true);
    setShowCreateModal(false);
    const driveCount = albums.filter((a) => a.storage_type === 'gdrive').length;
    const newName = `Drive Sphere #${driveCount + 1}`;

    try {
      const newAlbum = await sphereRepository.createDriveAlbum(newName, accessToken);
      setAlbums((prev) => [newAlbum, ...prev]);
      setManagingAlbum(newAlbum);
    } catch (err: unknown) {
      console.error('Failed to create drive album:', err);
      const msg = err instanceof Error ? err.message : 'Unexpected Google Drive error.';
      toast(`Drive Error: ${msg}`, 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const createDriveSphere = () => {
    if (!isDriveConfigured) {
      toast('Set VITE_GOOGLE_CLIENT_ID in .env to enable optional Google Drive sync.', 'info');
      return;
    }
    if (!driveToken) {
      connectDrive((freshToken) => {
        void runCreateDriveSphere(freshToken);
      });
      return;
    }
    void runCreateDriveSphere(driveToken);
  };

  const saveAlbumName = async (e: React.MouseEvent | React.KeyboardEvent, album: Album) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) return setEditingId(null);

    try {
      const updated = await sphereRepository.renameAlbum(album, trimmed, driveToken);
      setAlbums((prev) => prev.map((a) => (a.id === album.id ? updated : a)));
    } catch (err) {
      console.error('Failed to rename album', err);
      toast(err instanceof Error ? err.message : 'Failed to rename sphere.', 'error');
    }
    setEditingId(null);
  };

  const deleteAlbum = async (e: React.MouseEvent, album: Album) => {
    e.stopPropagation();
    const isDrive = album.storage_type === 'gdrive';
    const confirmed = await confirm({
      title: 'Delete Sphere',
      message: isDrive
        ? 'Delete this Google Drive sphere folder and all photos inside it? This removes it from your Drive.'
        : 'Delete this local sphere and all photos stored inside this browser?',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await sphereRepository.deleteAlbum(album, driveToken);
      setAlbums((prev) => prev.filter((a) => a.id !== album.id));
      toast('Sphere deleted.', 'success');
    } catch (err) {
      console.error('Failed to delete album', err);
      toast(err instanceof Error ? err.message : 'Failed to delete sphere.', 'error');
    }
  };

  const containerVars = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.08 } },
  };

  const itemVars = {
    hidden: { opacity: 0, y: 24 },
    show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 100, damping: 20 } },
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-art-bg flex items-center justify-center">
        <Loader2 className="animate-spin text-art-accent w-10 h-10" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-art-bg text-art-text font-sans p-6 sm:p-10 md:p-20 relative overflow-y-auto custom-scrollbar">
      <SpatialBackground />

      <header className="mb-12 sm:mb-20 flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-art-line pb-8 relative z-10 gap-6">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <Link to="/" className="hover:text-art-accent transition-colors">
              <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-[0.3em] text-art-text">Your Vault</h1>
            </Link>
            <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-art-accent/10 text-art-accent border border-art-accent/20 flex items-center gap-1.5 shadow-sm">
              <HardDrive size={12} /> Local-First
            </span>
          </div>
          <p className="text-art-text-dim text-[12px] tracking-[0.2em] uppercase mt-2 font-black opacity-60">
            Zero Backend • Browser IndexedDB & Optional Google Drive
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {isDriveConfigured && (
            !isDriveConnected ? (
              <button
                type="button"
                onClick={() => connectDrive()}
                className="px-6 py-3 rounded-full bg-[#4285F4] text-white text-[11px] hover:bg-[#3367D6] uppercase tracking-widest transition-all font-black shadow-md flex items-center gap-2"
              >
                <Cloud size={14} /> Connect Drive
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="px-5 py-3 rounded-full warm-glass text-[11px] text-[#4285F4] uppercase tracking-widest font-black shadow-sm flex items-center gap-2 border-[#4285F4]/30">
                  <Cloud size={14} /> Drive Connected
                </span>
                <button
                  type="button"
                  onClick={disconnectDrive}
                  aria-label="Disconnect Google Drive"
                  title="Disconnect Google Drive"
                  className="p-3 rounded-full warm-glass text-art-text-dim hover:text-red-500 transition-colors shadow-sm"
                >
                  <LogOut size={15} />
                </button>
              </div>
            )
          )}

          <ThemeToggle />
        </div>
      </header>

      <motion.div variants={containerVars} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 sm:gap-8 relative z-10">
        {/* Create New Card */}
        <motion.button
          variants={itemVars}
          type="button"
          onClick={() => setShowCreateModal(true)}
          disabled={isCreating}
          className="group flex flex-col items-center justify-center h-64 sm:h-72 rounded-[2.5rem] border-2 border-dashed border-art-line bg-art-glass-bg hover:border-art-accent/50 hover:bg-white/10 transition-all text-art-text-dim hover:text-art-accent cursor-pointer"
        >
          {isCreating ? (
            <Loader2 className="w-10 h-10 animate-spin" />
          ) : (
            <>
              <div className="p-4 rounded-full warm-glass mb-4 group-hover:scale-110 group-hover:text-art-accent transition-all shadow-sm">
                <Plus className="w-8 h-8" />
              </div>
              <span className="text-[12px] font-black uppercase tracking-[0.3em]">
                Initialize Sphere
              </span>
              <span className="text-[10px] text-art-text-dim/60 font-bold uppercase tracking-wider mt-1.5">
                {isDriveConfigured ? 'Local or Google Drive' : 'Private Browser Storage'}
              </span>
            </>
          )}
        </motion.button>

        {/* Existing Albums */}
        {albums.map((album) => {
          const isLocal = album.storage_type === 'local';

          return (
            <motion.div variants={itemVars} key={album.id}>
              <div
                onClick={() => setManagingAlbum(album)}
                className="group relative h-64 sm:h-72 rounded-[2.5rem] warm-glass p-8 flex flex-col justify-between hover:border-art-accent/30 hover:shadow-xl hover:shadow-art-accent/5 transition-all overflow-hidden cursor-pointer"
              >
                <div className="z-10 relative">
                  <div className="flex justify-between items-start mb-6">
                    <div className="flex items-center gap-2">
                      <div className="w-12 h-12 rounded-2xl bg-art-glass-bg border border-art-line flex items-center justify-center text-art-text-dim group-hover:border-art-accent/50 group-hover:text-art-accent transition-colors shadow-sm">
                        {isLocal ? <HardDrive size={18} className="text-art-accent" /> : <Cloud size={18} className="text-[#4285F4]" />}
                      </div>

                      <span className={`text-[9px] uppercase tracking-wider px-2.5 py-1 rounded-full font-black border flex items-center gap-1 ${
                        isLocal
                          ? 'bg-art-accent/10 text-art-accent border-art-accent/20'
                          : 'bg-[#4285F4]/10 text-[#4285F4] border-[#4285F4]/20'
                      }`}>
                        {isLocal ? 'Local Storage' : 'Google Drive'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => void deleteAlbum(e, album)}
                      title="Delete Sphere"
                      aria-label={`Delete ${album.name}`}
                      className="text-art-text-dim/40 hover:text-red-500 p-2 rounded-full hover:bg-red-500/10 transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  {editingId === album.id ? (
                    <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        aria-label="Sphere name"
                        className="bg-art-glass-bg border border-art-accent/30 text-art-text px-4 py-2 rounded-xl text-lg font-bold outline-none w-full shadow-inner"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveAlbumName(e, album);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <div className="flex gap-2 mt-2">
                        <button
                          type="button"
                          onClick={(e) => void saveAlbumName(e, album)}
                          aria-label="Save name"
                          className="p-2 bg-art-accent text-white rounded-lg hover:bg-art-accent/80 transition-colors shadow-sm"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="p-2 bg-art-glass-bg border border-art-line text-art-text-dim rounded-lg hover:bg-art-text/5 transition-colors shadow-sm"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="text-xl font-black tracking-tight text-art-text group-hover:text-art-accent transition-colors line-clamp-2">{album.name}</h3>
                        <p className="text-[11px] text-art-text-dim uppercase tracking-[0.2em] mt-3 font-bold opacity-60">
                          {new Date(album.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditName(album.name);
                          setEditingId(album.id);
                        }}
                        title="Rename"
                        aria-label={`Rename ${album.name}`}
                        className="text-art-text-dim/30 hover:text-art-text p-2 rounded-full hover:bg-art-text/5 transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <Pencil size={14} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="z-10 relative flex items-center gap-3 text-[11px] uppercase tracking-[0.3em] font-black text-art-text-dim group-hover:text-art-text transition-colors">
                  Open Space <ArrowRight size={14} className="group-hover:translate-x-2 transition-transform text-art-accent" />
                </div>
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Choice Modal for Sphere Creation */}
      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setShowCreateModal(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Create Memory Sphere"
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-art-bg border border-art-line p-8 sm:p-10 rounded-[2.5rem] max-w-lg w-full shadow-2xl relative"
            >
              <div className="flex justify-between items-start mb-8">
                <div>
                  <h3 className="text-2xl font-black uppercase tracking-wider text-art-text">Create Memory Sphere</h3>
                  <p className="text-art-text-dim text-[11px] uppercase tracking-[0.2em] mt-1.5 font-bold opacity-60">Select storage location</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  aria-label="Close modal"
                  className="p-2.5 hover:bg-art-text/5 rounded-full transition-all text-art-text-dim"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => void createLocalSphere()}
                  className="w-full text-left p-6 rounded-2xl warm-glass border border-art-accent/40 hover:border-art-accent hover:bg-art-accent/5 transition-all group flex items-start gap-4 shadow-sm"
                >
                  <div className="p-3.5 rounded-2xl bg-art-accent/10 text-art-accent group-hover:scale-110 transition-transform shadow-inner">
                    <HardDrive size={24} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-sm uppercase tracking-wider text-art-text group-hover:text-art-accent transition-colors">
                        Browser Local Storage
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[9px] uppercase font-black bg-art-accent/20 text-art-accent tracking-wider">
                        Instant
                      </span>
                    </div>
                    <p className="text-[11px] text-art-text-dim font-medium mt-1.5 leading-relaxed">
                      100% private and offline. Files stay inside your browser's IndexedDB with zero accounts or servers.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={createDriveSphere}
                  className="w-full text-left p-6 rounded-2xl warm-glass border border-art-line hover:border-[#4285F4]/60 hover:bg-[#4285F4]/5 transition-all group flex items-start gap-4 shadow-sm"
                >
                  <div className="p-3.5 rounded-2xl bg-[#4285F4]/10 text-[#4285F4] group-hover:scale-110 transition-transform shadow-inner">
                    <Cloud size={24} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-sm uppercase tracking-wider text-art-text group-hover:text-[#4285F4] transition-colors">
                        Google Drive (BYOS)
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[9px] uppercase font-black tracking-wider ${
                        !isDriveConfigured
                          ? 'bg-art-line text-art-text-dim'
                          : isDriveConnected
                            ? 'bg-[#4285F4]/20 text-[#4285F4]'
                            : 'bg-gray-500/20 text-art-text-dim'
                      }`}>
                        {!isDriveConfigured ? 'Needs Client ID' : isDriveConnected ? 'Connected' : 'Connect'}
                      </span>
                    </div>
                    <p className="text-[11px] text-art-text-dim font-medium mt-1.5 leading-relaxed">
                      Store photos and a <code className="font-mono">sphere.json</code> manifest right inside your own Google Drive folder. No database required.
                    </p>
                  </div>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {managingAlbum && (
          <Suspense fallback={null}>
            <SphereManageModal
              key={managingAlbum.id}
              album={managingAlbum}
              onClose={() => {
                setManagingAlbum(null);
                void fetchAlbums();
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
}
