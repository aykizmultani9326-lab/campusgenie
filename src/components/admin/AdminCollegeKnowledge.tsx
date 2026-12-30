import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  RefreshCw,
  Trash2,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import type { UploadedFileSummary } from '../../utils/chat';

interface AdminCollegeKnowledgeProps {
  token: string;
  files: UploadedFileSummary[];
  isLoading: boolean;
  onFilesChange: (updater: (prev: UploadedFileSummary[]) => UploadedFileSummary[]) => void;
  onRefresh: () => void;
  onSessionExpired: () => void;
}

interface PineconeInfo {
  configured: boolean;
  indexName?: string;
  totalRecordCount?: number;
  dimension?: number;
  testedAt?: string;
  reason?: string;
}

interface PineconeSyncProgress {
  running: boolean;
  phase: 'idle' | 'preparing' | 'syncing' | 'waiting' | 'done' | 'error';
  completedParts: number;
  syncedParts: number;
  skippedParts: number;
  totalParts: number;
  syncedFiles: number;
  totalFiles: number;
  totalRecordCount?: number;
  waitSecondsRemaining?: number;
  retryAttempt?: number;
  message: string;
  testedAt?: string;
  reason?: string;
}

function formatUploadDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function AdminCollegeKnowledge({
  token,
  files,
  isLoading,
  onFilesChange,
  onRefresh,
  onSessionExpired,
}: AdminCollegeKnowledgeProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Pinecone Integration State
  const [pineconeInfo, setPineconeInfo] = useState<PineconeInfo | null>(null);
  const [isTestingPinecone, setIsTestingPinecone] = useState(false);
  const [isSyncingPinecone, setIsSyncingPinecone] = useState(false);
  const [isFixingPinecone, setIsFixingPinecone] = useState(false);
  const [syncProgress, setSyncProgress] = useState<PineconeSyncProgress | null>(null);
  const [pineconeNotice, setPineconeNotice] = useState<string | null>(null);
  const [pineconeError, setPineconeError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const syncPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchPineconeStatus = async () => {
    try {
      const res = await fetch('/api/admin/pinecone/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setPineconeInfo(data);
        if (!data.configured && data.reason) {
          setPineconeError(data.reason);
        } else {
          setPineconeError(null);
        }
      }
    } catch {
      // Ignore initial load error
    }
  };

  const stopSyncPolling = () => {
    if (syncPollRef.current) {
      clearInterval(syncPollRef.current);
      syncPollRef.current = null;
    }
  };

  const pollSyncStatus = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/admin/pinecone/sync-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        stopSyncPolling();
        onSessionExpired();
        return false;
      }
      if (!res.ok) return true;
      const progress = (await res.json()) as PineconeSyncProgress;
      setSyncProgress(progress);

      if (progress.running) {
        setIsSyncingPinecone(true);
        return true;
      }

      stopSyncPolling();
      setIsSyncingPinecone(false);

      if (progress.phase === 'done') {
        const recordNote =
          progress.totalRecordCount !== undefined
            ? ` Index record count: ${progress.totalRecordCount}.`
            : '';
        setPineconeNotice(
          `${progress.message || `${progress.completedParts} of ${progress.totalParts} parts synced`}.${recordNote}`
        );
        fetchPineconeStatus();
      } else if (progress.phase === 'error' && progress.reason) {
        setPineconeError(progress.reason);
        fetchPineconeStatus();
      }
      return false;
    } catch {
      return true;
    }
  };

  const startSyncPolling = () => {
    stopSyncPolling();
    syncPollRef.current = setInterval(() => {
      void pollSyncStatus();
    }, 1500);
  };

  useEffect(() => {
    fetchPineconeStatus();
    void (async () => {
      const res = await fetch('/api/admin/pinecone/sync-status', {
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (res && res.ok) {
        const progress = (await res.json()) as PineconeSyncProgress;
        if (progress.running) {
          setSyncProgress(progress);
          setIsSyncingPinecone(true);
          startSyncPolling();
        }
      }
    })();
    return () => {
      stopSyncPolling();
    };
  }, [token]);

  const handleTestPinecone = async () => {
    setIsTestingPinecone(true);
    setPineconeError(null);
    setPineconeNotice(null);
    try {
      const res = await fetch('/api/admin/pinecone/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      setPineconeInfo({
        configured: Boolean(data.success),
        indexName: data.indexName,
        totalRecordCount: data.totalRecordCount,
        dimension: data.dimension,
        testedAt: data.testedAt,
        reason: data.reason,
      });
      if (data.success) {
        setPineconeNotice(
          `Pinecone connection verified! Index "${data.indexName}" has ${data.totalRecordCount ?? 0} vectors (${data.dimension || 768}-dim, gemini-embedding-2).`
        );
      } else {
        setPineconeError(data.reason || 'Pinecone connection failed.');
      }
    } catch (err) {
      setPineconeError(err instanceof Error ? err.message : 'Failed to test Pinecone connection.');
    } finally {
      setIsTestingPinecone(false);
    }
  };

  const handleSyncFilesToPinecone = async () => {
    setIsSyncingPinecone(true);
    setPineconeError(null);
    setPineconeNotice(null);
    try {
      const res = await fetch('/api/admin/pinecone/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        setIsSyncingPinecone(false);
        return;
      }
      const data = await res.json();
      if (data.started) {
        if (data.progress) {
          setSyncProgress(data.progress as PineconeSyncProgress);
        }
        startSyncPolling();
      } else if (data.success) {
        setIsSyncingPinecone(false);
        setPineconeNotice(
          `Successfully synced ${data.syncedFiles} files (${data.totalChunks} parts) to Pinecone! Index record count: ${data.totalRecordCount}.`
        );
        fetchPineconeStatus();
      } else {
        setIsSyncingPinecone(false);
        setPineconeError(data.reason || 'Failed to sync files to Pinecone.');
      }
    } catch (err) {
      setIsSyncingPinecone(false);
      setPineconeError(err instanceof Error ? err.message : 'Error syncing files to Pinecone.');
    }
  };

  const handleFixPineconeIndex = async () => {
    setIsFixingPinecone(true);
    setPineconeError(null);
    setPineconeNotice(null);
    try {
      const res = await fetch('/api/admin/pinecone/fix-index', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await res.json();
      if (data.success) {
        setPineconeInfo({
          configured: true,
          indexName: data.indexName,
          totalRecordCount: data.totalRecordCount ?? 0,
          dimension: data.dimension,
          testedAt: data.testedAt,
        });
        setPineconeNotice(
          data.message ||
            `Index "${data.indexName}" is ready with ${data.dimension} dimensions.`
        );
        fetchPineconeStatus();
      } else {
        setPineconeInfo((prev) => ({
          configured: prev?.configured ?? false,
          indexName: data.indexName ?? prev?.indexName,
          totalRecordCount: data.totalRecordCount ?? prev?.totalRecordCount,
          dimension: data.dimension ?? prev?.dimension,
          testedAt: data.testedAt ?? prev?.testedAt,
          reason: data.reason,
        }));
        setPineconeError(data.reason || 'Failed to fix Pinecone index.');
      }
    } catch (err) {
      setPineconeError(err instanceof Error ? err.message : 'Failed to fix Pinecone index.');
    } finally {
      setIsFixingPinecone(false);
    }
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setNotice(null);

    if (!file.name.toLowerCase().endsWith('.txt')) {
      setError('Please upload a valid .txt file.');
      return;
    }

    if (file.size > 1_000_000) {
      setError('File must be 1 MB or smaller.');
      return;
    }

    setIsUploading(true);
    try {
      const content = await file.text();
      if (!content.trim()) {
        throw new Error('The selected .txt file is empty.');
      }

      const res = await fetch('/api/admin/files', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: file.name,
          content,
        }),
      });

      if (res.status === 401) {
        onSessionExpired();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload file.');
      }

      const uploaded = data.file as UploadedFileSummary;
      onFilesChange((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      setNotice(`Uploaded "${uploaded.originalName}".`);
      if (data.pineconeWarning) {
        setPineconeError(`Pinecone sync warning: ${data.pineconeWarning}`);
      }
      fetchPineconeStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleUploadFile(e.target.files?.[0]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleUploadFile(e.dataTransfer.files?.[0]);
  };

  const handleDeleteFile = async (file: UploadedFileSummary) => {
    setError(null);
    setNotice(null);
    setDeletingId(file.id);

    try {
      const res = await fetch(`/api/admin/files/${encodeURIComponent(file.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not delete file.');
      }
      onFilesChange((prev) => prev.filter((f) => f.id !== file.id));
      setNotice(`Deleted "${file.originalName}".`);
      fetchPineconeStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="campus-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1
              className="text-2xl font-semibold tracking-tight text-[#1A1916] dark:text-[#F5F3EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              College Knowledge
            </h1>
            <p className="mt-1 text-sm text-[#64615A] dark:text-[#9C9990]">
              Upload <code className="font-mono text-xs">.txt</code> files for CampusGenie and manage uploaded documents.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestPinecone}
              disabled={isTestingPinecone || isFixingPinecone}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3.5 text-xs font-semibold text-[#1A1916] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:hover:bg-[#232724]"
            >
              <Activity className={`h-3.5 w-3.5 ${isTestingPinecone ? 'animate-spin text-[#1B4332] dark:text-[#74C69D]' : 'text-[#1B4332] dark:text-[#74C69D]'}`} />
              <span>{isTestingPinecone ? 'Testing…' : 'Test Pinecone'}</span>
            </button>

            <button
              type="button"
              onClick={handleFixPineconeIndex}
              disabled={isFixingPinecone || isTestingPinecone || isSyncingPinecone}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/60"
            >
              <Wrench className={`h-3.5 w-3.5 ${isFixingPinecone ? 'animate-spin' : ''}`} />
              <span>{isFixingPinecone ? 'Fixing index…' : 'Fix Pinecone Index'}</span>
            </button>

            <button
              type="button"
              onClick={handleSyncFilesToPinecone}
              disabled={isSyncingPinecone || isFixingPinecone}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#143326] disabled:opacity-60 dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D]"
            >
              <Zap className={`h-3.5 w-3.5 ${isSyncingPinecone ? 'animate-spin' : ''}`} />
              <span>
                {isSyncingPinecone
                  ? syncProgress?.totalParts
                    ? `${syncProgress.completedParts} of ${syncProgress.totalParts} parts synced`
                    : 'Syncing…'
                  : 'Sync files to Pinecone'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onRefresh();
                fetchPineconeStatus();
              }}
              disabled={isLoading}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DDD8CE] bg-white px-3.5 text-xs font-medium text-[#1A1916] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C312E] dark:bg-[#191C1A] dark:text-[#F2F0EB] dark:hover:bg-[#232724]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Pinecone Vector Index Status Card */}
        <div className="rounded-2xl border border-[#DDD8CE] bg-white p-4.5 shadow-2xs dark:border-[#2C312E] dark:bg-[#191C1A]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B4332]/10 text-[#1B4332] dark:bg-[#52B788]/20 dark:text-[#74C69D]">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                    Pinecone Vector Database
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      pineconeInfo?.configured
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        pineconeInfo?.configured ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    {pineconeInfo?.configured ? 'Connected' : 'Not Connected'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#64615A] dark:text-[#9C9990]">
                  Model: <span className="font-mono font-medium">gemini-embedding-2</span> (768-dim) · Splits uploaded files by course, section & semester
                </p>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs text-[#64615A] dark:text-[#9C9990]">Real Record Count</div>
              <div className="font-mono text-base font-bold text-[#1B4332] dark:text-[#74C69D]">
                {pineconeInfo?.totalRecordCount !== undefined ? `${pineconeInfo.totalRecordCount} vectors` : 'Checking…'}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#EAE6DD] pt-2.5 text-xs text-[#64615A] dark:border-[#262A27] dark:text-[#9C9990]">
            <div>
              Index:{' '}
              <span className="font-mono font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                {pineconeInfo?.indexName || 'PINECONE_INDEX'}
              </span>
            </div>
            <div>
              Dimensions:{' '}
              <span className="font-mono font-semibold text-[#1A1916] dark:text-[#F5F3EE]">
                {pineconeInfo?.dimension || 768}
              </span>
            </div>
            {pineconeInfo?.testedAt && (
              <div className="text-[11px] text-[#8C8980]">
                Last checked: {pineconeInfo.testedAt}
              </div>
            )}
          </div>

          {/* Live Sync Progress */}
          {isSyncingPinecone && syncProgress && (
            <div className="mt-3 rounded-xl border border-[#1B4332]/25 bg-[#F2F7F4] p-3 text-xs text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]">
              <div className="flex items-center justify-between gap-2 font-medium">
                <span>{syncProgress.message || 'Syncing…'}</span>
                {syncProgress.totalParts > 0 && (
                  <span className="font-mono tabular-nums">
                    {Math.round((syncProgress.completedParts / syncProgress.totalParts) * 100)}%
                  </span>
                )}
              </div>
              {syncProgress.totalParts > 0 && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1B4332]/15 dark:bg-[#52B788]/20">
                  <div
                    className="h-full rounded-full bg-[#1B4332] transition-all duration-300 dark:bg-[#52B788]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((syncProgress.completedParts / syncProgress.totalParts) * 100)
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Pinecone Error Alert (if any - NEVER show API key) */}
          {pineconeError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="min-w-0 flex-1">
                <span className="font-semibold">Pinecone Error:</span> {pineconeError}
              </div>
            </div>
          )}

          {/* Pinecone Notice */}
          {pineconeNotice && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0 flex-1 font-medium">{pineconeNotice}</div>
            </div>
          )}
        </div>

        {/* One Big Upload File Box */}
        <div
          data-testid="knowledge-upload-box"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors sm:p-10 ${
            isDragging
              ? 'border-[#1B4332] bg-[#1B4332]/5 dark:border-[#52B788] dark:bg-[#52B788]/10'
              : 'border-[#D8D3C8] bg-white dark:border-[#2C312E] dark:bg-[#191C1A]'
          }`}
        >
          <input
            ref={fileInputRef}
            id="college-knowledge-file-input"
            type="file"
            accept=".txt,text/plain"
            disabled={isUploading}
            onChange={handleInputChange}
            className="sr-only"
          />

          <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F2F0EA] text-[#1B4332] dark:bg-[#252A27] dark:text-[#74C69D]">
            <Upload className="h-5 w-5" />
          </div>

          <h2 className="text-base font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
            Upload File
          </h2>
          <p className="mt-1 text-xs text-[#64615A] dark:text-[#9C9990]">
            Drop a <code className="font-mono">.txt</code> file here or click below to browse (max 1 MB)
          </p>

          <div className="mt-5">
            <label
              htmlFor="college-knowledge-file-input"
              className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[#1B4332] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#143326] dark:bg-[#52B788] dark:text-[#0E1712] dark:hover:bg-[#74C69D] ${
                isUploading ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              <Upload className="h-4 w-4" />
              <span>{isUploading ? 'Uploading…' : 'Upload File'}</span>
            </label>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5]"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-[#1B4332]/25 bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#1B4332] dark:border-[#52B788]/30 dark:bg-[#14261D] dark:text-[#A7F3D0]"
          >
            {notice}
          </div>
        )}

        {/* Uploaded Files List Only */}
        <section aria-label="Uploaded files" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2
              data-testid="knowledge-total-count"
              className="text-xs font-semibold uppercase tracking-wide text-[#64615A] dark:text-[#9C9990]"
            >
              Uploaded Files ({files.length})
            </h2>
          </div>

          {isLoading && files.length === 0 ? (
            <div className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center text-sm text-[#7A766E] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#8C8980]">
              Loading files…
            </div>
          ) : files.length === 0 ? (
            <div
              data-testid="knowledge-empty-state"
              className="rounded-2xl border border-[#E4E0D8] bg-white p-8 text-center text-sm text-[#7A766E] dark:border-[#292D2A] dark:bg-[#191C1A] dark:text-[#8C8980]"
            >
              No files uploaded
            </div>
          ) : (
            <ul
              data-testid="knowledge-files-list"
              className="divide-y divide-[#E4E0D8] rounded-2xl border border-[#E4E0D8] bg-white dark:divide-[#292D2A] dark:border-[#292D2A] dark:bg-[#191C1A]"
            >
              {files.map((file) => {
                const isDeleting = deletingId === file.id;
                return (
                  <li
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2F0EA] text-[#1B4332] dark:bg-[#252A27] dark:text-[#74C69D]">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#1A1916] dark:text-[#F2F0EB]">
                          {file.originalName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-[#64615A] dark:text-[#9C9990]">
                          <span>{formatUploadDate(file.uploadedAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatFileSize(file.size)}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDeleteFile(file)}
                      aria-label={`Delete "${file.originalName}"`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] px-3 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] disabled:opacity-60 dark:border-[#F87171]/30 dark:bg-[#2C1616] dark:text-[#FCA5A5] dark:hover:bg-[#3A1B1B]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{isDeleting ? 'Deleting…' : 'Delete'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
