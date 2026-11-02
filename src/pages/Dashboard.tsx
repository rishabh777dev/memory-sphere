import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ArrowRight, Loader2, Database, Pencil, Check, X, Trash2, Cloud, HardDrive, Sparkles } from 'lucide-react';
import * as FramerMotion from 'motion/react';
import { useGoogleLogin } from '@react-oauth/google';
import { SphereManageModal } from '../components/SphereManageModal';
import { useAuth } from '../hooks/useAuth';
import { albumService, type Album } from '../services/supabase';
import { localSphereService } from '../services/localStorage';
import { googleDriveService } from '../services/googleDrive';
import { ThemeToggle } from '../components/ThemeToggle';
import { SpatialBackground } from '../components/SpatialBackground';

const { motion, AnimatePresence } = FramerMotion;

export default function Dashboard() {
  const { user, isGuest, signOut } = useAuth();
  const [albums, setAlbums] = useState<Album[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [managingAlbum, setManagingAlbum] = useState<Album | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const navigate = useNavigate();

  const fetchAlbums = useCallback(async () => {
    setLoading(true);
    try {
      // 1. Fetch Local IndexedDB albums
      const localAlbums = await localSphereService.getAlbums();

      // 2. Fetch Supabase Cloud albums if user has a real account
      let cloudAlbums: Album[] = [];
      if (user && user.id !== 'local-user') {
        try {
          cloudAlbums = await albumService.fetchAlbums(user.id);
        } catch (e) {
          console.warn('Could not fetch cloud albums:', e);
        }
      }

      setAlbums([...localAlbums, ...cloudAlbums]);
    } catch (err) {
      console.error('Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchAlbums();
  }, [fetchAlbums]);

  const loginWithGoogle = useGoogleLogin({
    onSuccess: (tokenResponse) => {
      setDriveToken(tokenResponse.access_token);
      alert('Google Drive connected successfully!');
    },
    onError: (error) => console.error('Google Login Failed', error),
    scope: 'https://www.googleapis.com/auth/drive.file',
  });

  // Create Local Browser Storage Sphere (IndexedDB)
  const createLocalSphere = async () => {
    setIsCreating(true);
    setShowCreateModal(false);
    const newName = `Local Sphere #${albums.filter(a => a.storage_type === 'local').length + 1}`;
    
    try {
      const newAlbum = await localSphereService.createAlbum(newName);
      setAlbums(prev => [newAlbum, ...prev]);
      setManagingAlbum(newAlbum);
    } catch (err: any) {
      console.error('Failed to create local album:', err);
      alert(`Local Storage Error: ${err.message || 'Could not save to browser storage.'}`);
    } finally {
      setIsCreating(false);
    }
  };

  // Create Google Drive Sphere
  const createDriveSphere = async () => {
    if (!driveToken) {
      loginWithGoogle();
      return;
    }

    if (!user || user.id === 'local-user') {
      alert("To sync with Google Drive across devices, please sign in with an account.");
      navigate('/auth');
      return;
    }

    setIsCreating(true);
    setShowCreateModal(false);
    const newName = `Drive Sphere #${albums.length + 1}`;
    
    try {
      const folderId = await googleDriveService.createFolder(driveToken, `MemorySphere - ${newName}`);
      const newAlbum = await albumService.createAlbum(user.id, newName);
      await albumService.updateAlbum(newAlbum.id, { drive_folder_id: folderId });
      
      const completeAlbum = { ...newAlbum, drive_folder_id: folderId, storage_type: 'gdrive' as const };
      setAlbums(prev => [completeAlbum, ...prev]);
      setManagingAlbum(completeAlbum);
    } catch (err: any) {
      console.error('Failed to create drive album:', err);
      alert(`Database Error: ${err.message || JSON.stringify(err)}`);
    } finally {
      setIsCreating(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const saveAlbumName = async (e: React.MouseEvent | React.KeyboardEvent, id: string) => {
    e.preventDefault();
    if (!editName.trim()) return setEditingId(null);

    try {
      if (localSphereService.isLocalId(id)) {
        await localSphereService.updateAlbumName(id, editName);
      } else {
        await albumService.updateAlbumName(id, editName);
      }
      setAlbums(prev => prev.map(a => a.id === id ? { ...a, name: editName } : a));
    } catch (err) {
      console.error('Failed to rename album', err);
    }
    setEditingId(null);
  };

  const deleteAlbum = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this sphere? All photos will be permanently removed.')) return;

    try {
      if (localSphereService.isLocalId(id)) {
        await localSphereService.deleteAlbum(id);
      } else {
        await albumService.deleteAlbum(id);
      }
      setAlbums(prev => prev.filter(a => a.id !== id));
    } catch (err) {
      console.error('Failed to delete album', err);
    }
  };

  const containerVars = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.1 } }
  };
  
  const itemVars = {
    hidden: { opacity: 0, y: 30 },
    show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 100, damping: 20 } }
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
          <div className="flex items-center gap-3">
            <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-[0.3em] text-art-text">Your Vault</h1>
            {isGuest && (
              <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-art-accent/10 text-art-accent border border-art-accent/20 flex items-center gap-1.5 shadow-sm">
                <HardDrive size={12} /> Local Mode
              </span>
            )}
          </div>
          <p className="text-art-text-dim text-[12px] tracking-[0.2em] uppercase mt-2 font-black opacity-60">
            {isGuest ? 'Local Browser Storage • No Cloud Dependencies' : 'Manage your Spatial Spheres & Cloud Vaults'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6">
          {/* Google Drive Status */}
          {!driveToken ? (
            <button 
              onClick={() => loginWithGoogle()}
              className="px-6 py-3 rounded-full bg-[#4285F4] text-white text-[11px] hover:bg-[#3367D6] uppercase tracking-widest transition-all font-black shadow-md flex items-center gap-2"
            >
              <Cloud size={14} /> Connect Google Drive
            </button>
          ) : (
            <div className="px-6 py-3 rounded-full warm-glass text-[11px] text-[#4285F4] uppercase tracking-widest font-black shadow-sm flex items-center gap-2 border-[#4285F4]/30">
              <Cloud size={14} /> Drive Connected
            </div>
          )}

          {isGuest ? (
            <button
              onClick={() => navigate('/auth')}
              className="px-6 py-3 rounded-full bg-art-accent/10 border border-art-accent/30 text-art-accent text-[11px] hover:bg-art-accent hover:text-white uppercase tracking-widest transition-all font-black shadow-sm"
            >
              Sign In to Cloud
            </button>
          ) : null}
          
          <div className="flex items-center gap-4">
            <ThemeToggle />
            <button 
              onClick={handleLogout} 
              className="px-8 py-4 rounded-full warm-glass text-[11px] text-art-text hover:text-art-accent uppercase tracking-widest transition-all font-black shadow-sm"
            >
              {isGuest ? 'Exit Local Mode' : 'Terminate Session'}
            </button>
          </div>
        </div>
      </header>

      <motion.div variants={containerVars} initial="hidden" animate="show" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 sm:gap-8 relative z-10">
        
        {/* Create New Card */}
        <motion.button 
          variants={itemVars}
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
                Local or Cloud Storage
              </span>
            </>
          )}
        </motion.button>

        {/* Existing Albums */}
        {albums.map((album) => {
          const isLocal = album.storage_type === 'local' || localSphereService.isLocalId(album.id);
          const isDrive = Boolean(album.drive_folder_id);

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
                        {isLocal ? <HardDrive size={18} className="text-art-accent" /> : isDrive ? <Cloud size={18} className="text-[#4285F4]" /> : <Database size={18} />}
                      </div>

                      {/* Storage Badge */}
                      <span className={`text-[9px] uppercase tracking-wider px-2.5 py-1 rounded-full font-black border flex items-center gap-1 ${
                        isLocal 
                          ? 'bg-art-accent/10 text-art-accent border-art-accent/20' 
                          : isDrive 
                            ? 'bg-[#4285F4]/10 text-[#4285F4] border-[#4285F4]/20' 
                            : 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                      }`}>
                        {isLocal ? 'Local Storage' : isDrive ? 'Google Drive' : 'Cloud'}
                      </span>
                    </div>

                    <button 
                      onClick={(e) => deleteAlbum(e, album.id)}
                      title="Delete Sphere"
                      className="text-art-text-dim/40 hover:text-red-500 p-2 rounded-full hover:bg-red-50/50 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  {editingId === album.id ? (
                    <div className="flex flex-col gap-2" onClick={e => e.stopPropagation()}>
                      <input 
                        type="text" 
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="bg-art-glass-bg border border-art-accent/30 text-art-text px-4 py-2 rounded-xl text-lg font-bold outline-none w-full shadow-inner"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveAlbumName(e as any, album.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                      />
                      <div className="flex gap-2 mt-2">
                        <button onClick={(e) => saveAlbumName(e, album.id)} className="p-2 bg-art-accent text-white rounded-lg hover:bg-art-accent/80 transition-colors shadow-sm"><Check size={14} /></button>
                        <button onClick={() => setEditingId(null)} className="p-2 bg-art-glass-bg border border-art-line text-art-text-dim rounded-lg hover:bg-white/10 transition-colors shadow-sm"><X size={14} /></button>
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
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditName(album.name);
                          setEditingId(album.id);
                        }}
                        title="Rename"
                        className="text-art-text-dim/30 hover:text-art-text p-2 rounded-full hover:bg-white/50 transition-colors opacity-0 group-hover:opacity-100"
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
                  onClick={() => setShowCreateModal(false)}
                  className="p-2.5 hover:bg-white/10 rounded-full transition-all text-art-text-dim"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                {/* Local Storage Option */}
                <button
                  type="button"
                  onClick={createLocalSphere}
                  className="w-full text-left p-6 rounded-2xl warm-glass border border-art-accent/40 hover:border-art-accent hover:bg-art-accent/5 transition-all group flex items-start gap-4 shadow-sm"
                >
                  <div className="p-3.5 rounded-2xl bg-art-accent/10 text-art-accent group-hover:scale-110 transition-transform shadow-inner">
                    <HardDrive size={24} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-sm uppercase tracking-wider text-art-text group-hover:text-art-accent transition-colors">
                        Browser Local Storage
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[9px] uppercase font-black bg-art-accent/20 text-art-accent tracking-wider">
                        Recommended
                      </span>
                    </div>
                    <p className="text-[11px] text-art-text-dim font-medium mt-1.5 leading-relaxed">
                      100% private. Files are stored directly in your browser's IndexedDB. No Google Drive or Supabase account needed.
                    </p>
                  </div>
                </button>

                {/* Google Drive Option */}
                <button
                  type="button"
                  onClick={createDriveSphere}
                  className="w-full text-left p-6 rounded-2xl warm-glass border border-art-line hover:border-[#4285F4]/60 hover:bg-[#4285F4]/5 transition-all group flex items-start gap-4 shadow-sm"
                >
                  <div className="p-3.5 rounded-2xl bg-[#4285F4]/10 text-[#4285F4] group-hover:scale-110 transition-transform shadow-inner">
                    <Cloud size={24} />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-sm uppercase tracking-wider text-art-text group-hover:text-[#4285F4] transition-colors">
                        Google Drive (BYOS)
                      </span>
                      {driveToken ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[9px] uppercase font-black bg-[#4285F4]/20 text-[#4285F4] tracking-wider">
                          Connected
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[9px] uppercase font-black bg-gray-500/20 text-gray-400 tracking-wider">
                          Requires Auth
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-art-text-dim font-medium mt-1.5 leading-relaxed">
                      Store spatial photos in your personal Google Drive folder and sync metadata across devices.
                    </p>
                  </div>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {managingAlbum && (
        <SphereManageModal 
          albumId={managingAlbum.id} 
          albumName={managingAlbum.name} 
          driveToken={driveToken}
          onClose={() => {
            setManagingAlbum(null);
            fetchAlbums();
          }} 
        />
      )}
    </div>
  );
}
