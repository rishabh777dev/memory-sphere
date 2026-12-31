import { useState, useEffect, useRef } from 'react';
import { X, Upload, Trash2, ArrowRight, Loader2, Info, Image as ImageIcon, Copy, Check, HardDrive, Cloud, ExternalLink } from 'lucide-react';
import * as FramerMotion from 'motion/react';
import { useNavigate } from 'react-router-dom';
import type { Album, Photo } from '../types';
import { useDriveAuth } from '../hooks/useDriveAuth';
import { sphereRepository } from '../services/sphereRepository';

const { motion } = FramerMotion;

interface SphereManageModalProps {
  album: Album;
  onClose: () => void;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_SIZE_MB = 25;
const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;

export function SphereManageModal({ album: initialAlbum, onClose }: SphereManageModalProps) {
  const { token: driveToken } = useDriveAuth();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [album, setAlbum] = useState<Album>(initialAlbum);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<'photos' | 'info'>('photos');
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const trackedBlobUrlsRef = useRef<Set<string>>(new Set());
  const navigate = useNavigate();

  const isLocal = album.storage_type === 'local';
  const driveFolderUrl = sphereRepository.getDriveFolderUrl(album);

  const revokeTrackedUrls = () => {
    for (const url of trackedBlobUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    trackedBlobUrlsRef.current.clear();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      setLoading(true);
      setStatusMessage(null);
      revokeTrackedUrls();

      try {
        const loaded = await sphereRepository.loadSphere(initialAlbum.id, driveToken);
        if (cancelled) {
          if (loaded) sphereRepository.revokePhotoUrls(loaded.photos);
          return;
        }
        if (!loaded) {
          setStatusMessage({ type: 'error', text: 'This sphere could not be found.' });
          return;
        }
        loaded.photos.forEach((p) => {
          if (p.image_url.startsWith('blob:')) trackedBlobUrlsRef.current.add(p.image_url);
        });
        setAlbum(loaded.album);
        setPhotos(loaded.photos);
      } catch (err) {
        console.error('Failed to initialize manager:', err);
        if (!cancelled) {
          setStatusMessage({
            type: 'error',
            text: err instanceof Error && err.message === 'DRIVE_AUTH_REQUIRED'
              ? 'Connect Google Drive on the dashboard to manage this sphere.'
              : 'Failed to load sphere photos. Please try again.',
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void init();

    return () => {
      cancelled = true;
      revokeTrackedUrls();
    };
  }, [initialAlbum.id, driveToken]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;

    const files = Array.from(e.target.files);
    e.target.value = '';

    const validFiles = files.filter((file) => ALLOWED_TYPES.includes(file.type) && file.size <= MAX_SIZE_BYTES);
    const rejectedCount = files.length - validFiles.length;
    if (rejectedCount > 0) {
      setStatusMessage({
        type: 'info',
        text: `Skipped ${rejectedCount} file${rejectedCount > 1 ? 's' : ''}. Only JPG, PNG, WebP, or GIF up to ${MAX_SIZE_MB} MB are supported.`,
      });
    } else {
      setStatusMessage(null);
    }

    if (validFiles.length === 0) return;
    setUploading(true);

    try {
      const { photos: newPhotos, album: updatedAlbum } = await sphereRepository.addPhotos(album, validFiles, driveToken);
      newPhotos.forEach((p) => {
        if (p.image_url.startsWith('blob:')) trackedBlobUrlsRef.current.add(p.image_url);
      });
      setAlbum(updatedAlbum);
      setPhotos((prev) => [...newPhotos, ...prev]);
    } catch (err) {
      console.error('Upload failed', err);
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to add photos.',
      });
    } finally {
      setUploading(false);
    }
  };

  const deletePhoto = async (photo: Photo) => {
    setStatusMessage(null);
    try {
      const updatedAlbum = await sphereRepository.deletePhoto(album, photo, driveToken);
      if (photo.image_url.startsWith('blob:')) {
        URL.revokeObjectURL(photo.image_url);
        trackedBlobUrlsRef.current.delete(photo.image_url);
      }
      setAlbum(updatedAlbum);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    } catch (err) {
      console.error('Failed to remove photo from gallery', err);
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete photo. Please try again.',
      });
    }
  };

  const updateMetadata = async (photoId: string, updates: { title?: string; description?: string }) => {
    const existing = photos.find((p) => p.id === photoId);
    if (!existing) return;
    if (
      (updates.title === undefined || updates.title === (existing.title ?? '')) &&
      (updates.description === undefined || updates.description === (existing.description ?? ''))
    ) {
      return;
    }

    try {
      const updatedAlbum = await sphereRepository.updatePhotoMetadata(album, photoId, updates, driveToken);
      setAlbum(updatedAlbum);
      setPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, ...updates } : p)));
    } catch (err) {
      console.error('Failed to update metadata', err);
      setStatusMessage({ type: 'error', text: 'Failed to save photo details.' });
    }
  };

  const copyFolderLink = async () => {
    if (!driveFolderUrl) return;
    try {
      await navigator.clipboard.writeText(driveFolderUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMessage({ type: 'error', text: 'Could not copy link automatically. Copy it manually from the box.' });
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`Manage ${album.name}`}
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl h-[90vh] md:h-[85vh] bg-art-bg border border-art-line rounded-[2.5rem] overflow-hidden flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex justify-between items-center p-6 md:p-8 border-b border-art-line bg-art-glass-bg backdrop-blur-md">
          <div className="flex gap-6 items-center">
            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-xl md:text-2xl font-black uppercase tracking-[0.2em] text-art-text">Vault Registry</h2>
                <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border flex items-center gap-1 ${
                  isLocal
                    ? 'bg-art-accent/10 text-art-accent border-art-accent/20'
                    : 'bg-[#4285F4]/10 text-[#4285F4] border-[#4285F4]/20'
                }`}>
                  {isLocal ? <HardDrive size={10} /> : <Cloud size={10} />}
                  {isLocal ? 'Browser Local Storage' : 'Google Drive'}
                </span>
              </div>
              <p className="text-art-text-dim text-[11px] tracking-widest mt-1 font-bold">{album.name}</p>
            </div>

            <div className="hidden sm:flex bg-art-bg/60 rounded-2xl p-1 border border-art-line shadow-inner">
              <button
                type="button"
                onClick={() => setActiveTab('photos')}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'photos' ? 'bg-art-text text-art-bg shadow-lg' : 'text-art-text-dim hover:text-art-text'}`}
              >
                <ImageIcon size={14} /> Assets
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('info')}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'info' ? 'bg-art-text text-art-bg shadow-lg' : 'text-art-text-dim hover:text-art-text'}`}
              >
                <Info size={14} /> Storage Info
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-3 text-art-text-dim hover:text-art-text hover:bg-art-text/5 rounded-full transition-all"
          >
            <X size={20} />
          </button>
        </div>

        {/* Mobile Tabs */}
        <div className="sm:hidden flex border-b border-art-line bg-art-glass-bg/50">
          <button type="button" onClick={() => setActiveTab('photos')} className={`flex-1 py-4 text-[10px] font-black uppercase tracking-[0.2em] ${activeTab === 'photos' ? 'text-art-accent border-b-2 border-art-accent' : 'text-art-text-dim'}`}>Assets</button>
          <button type="button" onClick={() => setActiveTab('info')} className={`flex-1 py-4 text-[10px] font-black uppercase tracking-[0.2em] ${activeTab === 'info' ? 'text-art-accent border-b-2 border-art-accent' : 'text-art-text-dim'}`}>Info</button>
        </div>

        {statusMessage && (
          <div className={`mx-6 md:mx-10 mt-5 px-4 py-3 rounded-xl text-[11px] font-bold flex items-center justify-between gap-4 border ${
            statusMessage.type === 'error'
              ? 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400'
              : 'bg-art-accent/10 border-art-accent/20 text-art-accent'
          }`}>
            <span>{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Dismiss message"
              className="opacity-70 hover:opacity-100"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6 md:p-10 custom-scrollbar">
          {loading ? (
            <div className="flex justify-center items-center h-64">
              <Loader2 className="w-10 h-10 animate-spin text-art-accent" />
            </div>
          ) : activeTab === 'photos' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6">
              <label className="relative aspect-square flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-art-line bg-art-glass-bg/50 hover:bg-art-glass-bg hover:border-art-accent/50 cursor-pointer transition-all group overflow-hidden shadow-sm">
                <input
                  type="file"
                  multiple
                  accept={ALLOWED_TYPES.join(',')}
                  className="hidden"
                  onChange={handleFileUpload}
                  disabled={uploading}
                />
                {uploading ? (
                  <Loader2 className="w-8 h-8 animate-spin text-art-accent" />
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-art-text-dim group-hover:text-art-accent mb-3 transition-colors" />
                    <span className="text-[11px] font-black uppercase tracking-widest text-art-text-dim group-hover:text-art-accent">Add Photos</span>
                    <span className="text-[9px] uppercase tracking-wider text-art-text-dim/60 mt-1 font-bold">
                      {isLocal ? 'IndexedDB Local' : 'Upload to Drive'}
                    </span>
                  </>
                )}
              </label>

              {photos.map((photo) => (
                <div key={photo.id} className="relative aspect-square rounded-3xl overflow-hidden group border border-art-line bg-art-glass-bg shadow-sm flex flex-col">
                  <img src={photo.image_url} alt={photo.title || 'Memory'} className="w-full h-full object-cover opacity-95 sm:group-hover:opacity-30 transition-all duration-500" />
                  <div className="absolute inset-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-all p-3 sm:p-4 flex flex-col justify-between bg-art-bg/75 sm:bg-art-bg/80 backdrop-blur-sm">
                    <div className="space-y-1.5 sm:space-y-2">
                      <input
                        type="text"
                        aria-label="Photo title"
                        placeholder="Title"
                        defaultValue={photo.title || ''}
                        onBlur={(e) => void updateMetadata(photo.id, { title: e.target.value })}
                        className="w-full bg-art-bg/90 border border-art-line rounded-xl px-3 py-1.5 text-[11px] text-art-text outline-none focus:border-art-accent transition-all shadow-sm"
                      />
                      <textarea
                        aria-label="Photo description"
                        placeholder="Description"
                        defaultValue={photo.description || ''}
                        onBlur={(e) => void updateMetadata(photo.id, { description: e.target.value })}
                        className="w-full bg-art-bg/90 border border-art-line rounded-xl px-3 py-1.5 text-[10px] text-art-text-dim outline-none focus:border-art-accent transition-all h-12 sm:h-16 resize-none shadow-sm"
                      />
                    </div>
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => void deletePhoto(photo)}
                        aria-label={`Delete ${photo.title || 'photo'}`}
                        className="p-2.5 sm:p-3 bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white rounded-full transition-all shadow-sm"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : isLocal ? (
            <div className="max-w-xl mx-auto space-y-8 py-8 text-center">
              <div className="p-6 bg-art-accent/10 border border-art-accent/30 rounded-[2.5rem] inline-block shadow-inner">
                <HardDrive size={48} className="text-art-accent mx-auto" />
              </div>
              <div>
                <h3 className="text-2xl font-black uppercase tracking-widest text-art-text">100% Local & Private</h3>
                <p className="text-[12px] text-art-text-dim mt-3 font-medium leading-relaxed max-w-md mx-auto">
                  This sphere is stored locally on this device via IndexedDB. Your photos never leave your browser and work completely offline.
                </p>
              </div>
              <div className="p-6 warm-glass rounded-2xl border border-art-line text-left space-y-2">
                <p className="text-[11px] font-black uppercase tracking-wider text-art-text">Benefits of Local Storage:</p>
                <ul className="text-[11px] text-art-text-dim list-disc list-inside space-y-1 font-medium">
                  <li>Zero upload wait — instant 3D rendering</li>
                  <li>No accounts, databases, or servers required</li>
                  <li>Works offline without an internet connection</li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="max-w-xl mx-auto space-y-8 py-8 text-center">
              <div className="p-6 bg-[#4285F4]/10 border border-[#4285F4]/30 rounded-[2.5rem] inline-block shadow-inner">
                <Cloud size={48} className="text-[#4285F4] mx-auto" />
              </div>
              <div>
                <h3 className="text-2xl font-black uppercase tracking-widest text-art-text">Google Drive Manifest</h3>
                <p className="text-[12px] text-art-text-dim mt-3 font-medium leading-relaxed max-w-md mx-auto">
                  Your photos stay private in your own Google Drive folder alongside a <code className="font-mono">sphere.json</code> manifest—no database or backend server is involved. Images are cached locally after loading for faster re-opens.
                </p>
              </div>
              {driveFolderUrl && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="flex-1 bg-art-glass-bg border border-art-line rounded-2xl px-5 py-4 text-xs font-mono truncate text-art-text-dim shadow-inner text-left">
                      {driveFolderUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyFolderLink()}
                      className={`px-6 py-4 rounded-2xl flex items-center justify-center gap-2 text-[11px] font-black uppercase tracking-widest transition-all ${copied ? 'bg-art-accent text-white' : 'bg-art-glass-bg border border-art-line text-art-text hover:border-art-accent shadow-sm'}`}
                    >
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                      {copied ? 'Copied' : 'Copy Link'}
                    </button>
                  </div>
                  <a
                    href={driveFolderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#4285F4] hover:underline"
                  >
                    Open Folder in Google Drive <ExternalLink size={13} />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="p-6 md:p-8 border-t border-art-line bg-art-glass-bg backdrop-blur-md flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="text-[11px] uppercase tracking-[0.3em] text-art-text-dim font-black hidden sm:block">
            {photos.length} Spatial Nodes Registered
          </div>
          <button
            type="button"
            onClick={() => navigate(`/sphere/${album.id}`)}
            className="w-full sm:w-auto flex items-center justify-center gap-4 px-10 py-5 bg-art-text text-art-bg rounded-2xl font-black uppercase tracking-[0.2em] hover:bg-art-accent hover:text-white transition-all shadow-xl shadow-art-text/10"
          >
            Enter Spatial Sphere <ArrowRight size={18} />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
