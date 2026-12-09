import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown2, CloseCircle, Flash, Gallery, Refresh2, Stop, TickCircle, Warning2 } from 'iconsax-reactjs';
import { api, json } from './drado-api';
import type { MediaJob } from './media';
import { useMedia } from './media';
import { promptCopyText } from './shot-output';
import { imageResolutionOptions } from './generation-settings';

export type BulkItem = {
  id: string;
  label: string;
  sublabel?: string;
  prompt: string;
  targetId: string;
  assetId?: string;
  hasExisting?: boolean;
};

type ItemStatus = 'idle' | 'running' | 'completed' | 'failed' | 'skipped';

export function BulkImageModal({
  open,
  title = 'Bulk Generate Image',
  subtitle = 'Pilih rasio, resolusi, dan kualitas lalu generate seluruh gambar sekaligus.',
  defaultRatio = '9:16',
  items,
  messageId,
  onClose,
}: {
  open: boolean;
  title?: string;
  subtitle?: string;
  defaultRatio?: string;
  items: BulkItem[];
  messageId: string;
  onClose: () => void;
}) {
  const { sessionId } = useMedia();
  const [aspectRatio, setAspectRatio] = useState(defaultRatio);
  const [resolution, setResolution] = useState(() => imageResolutionOptions(defaultRatio)[0]?.value || '1080x1920');
  const [quality, setQuality] = useState<'1K' | '2K'>('1K');
  const [filterScope, setFilterScope] = useState<'all' | 'missing'>('missing');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(items.filter(i => !i.hasExisting).map(i => i.id)));
  const [running, setRunning] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, { status: ItemStatus; error?: string }>>({});
  const [progress, setProgress] = useState({ current: 0, total: 0 });

  const abortControllerRef = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    if (open && !dialog.current?.open) {
      dialog.current?.showModal();
      setAspectRatio(defaultRatio);
      setResolution(imageResolutionOptions(defaultRatio)[0]?.value || '1024x1792');
      const initial = new Set<string>();
      items.forEach(item => {
        if (filterScope === 'all' || !item.hasExisting) {
          initial.add(item.id);
        }
      });
      setSelectedIds(initial);
      setStatuses({});
      setRunning(false);
      setProgress({ current: 0, total: initial.size });
    } else if (!open && dialog.current?.open) {
      dialog.current?.close();
    }
  }, [open, items, filterScope, defaultRatio]);

  // Sync resolution choices when aspect ratio changes
  function handleRatioChange(newRatio: string) {
    setAspectRatio(newRatio);
    const opts = imageResolutionOptions(newRatio);
    setResolution(opts[0]?.value || '1024x1024');
  }

  function handleScopeChange(newScope: 'all' | 'missing') {
    setFilterScope(newScope);
    const next = new Set<string>();
    items.forEach(item => {
      if (newScope === 'all' || !item.hasExisting) {
        next.add(item.id);
      }
    });
    setSelectedIds(next);
  }

  function toggleItem(id: string) {
    if (running) return;
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    if (running) return;
    setSelectedIds(new Set(items.map(i => i.id)));
  }

  function selectNone() {
    if (running) return;
    setSelectedIds(new Set());
  }

  async function startBulkGeneration() {
    if (running || selectedIds.size === 0) return;
    const queue = items.filter(item => selectedIds.has(item.id));
    if (queue.length === 0) return;

    setRunning(true);
    setProgress({ current: 0, total: queue.length });

    const newStatuses: Record<string, { status: ItemStatus; error?: string }> = {};
    queue.forEach(item => {
      newStatuses[item.id] = { status: 'idle' };
    });
    setStatuses(newStatuses);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let completedCount = 0;

    for (let i = 0; i < queue.length; i++) {
      if (controller.signal.aborted) break;
      const item = queue[i];

      setStatuses(prev => ({
        ...prev,
        [item.id]: { status: 'running' },
      }));

      try {
        const root = `/sessions/${sessionId}/media`;
        const res = await api<{ job: MediaJob }>(
          root,
          json({
            kind: 'image',
            messageId,
            targetId: item.targetId,
            assetId: item.assetId,
            prompt: promptCopyText(item.prompt),
            aspectRatio,
            imageSize: quality,
            size: resolution,
          })
        );

        const jobId = res.job.id;

        // Poll job completion before moving to next item
        let finished = false;
        while (!finished && !controller.signal.aborted) {
          await new Promise(r => setTimeout(r, 1800));
          if (controller.signal.aborted) break;

          try {
            const listData = await api<{ jobs: MediaJob[] }>(root);
            const currentJob = listData.jobs.find(j => j.id === jobId);
            if (currentJob?.status === 'completed') {
              finished = true;
              setStatuses(prev => ({
                ...prev,
                [item.id]: { status: 'completed' },
              }));
            } else if (currentJob?.status === 'failed') {
              finished = true;
              setStatuses(prev => ({
                ...prev,
                [item.id]: { status: 'failed', error: currentJob.error || 'Generasi gagal.' },
              }));
            }
          } catch {
            // Keep polling on transient network error
          }
        }
      } catch (err) {
        setStatuses(prev => ({
          ...prev,
          [item.id]: { status: 'failed', error: err instanceof Error ? err.message : 'Gagal mengirim permintaan.' },
        }));
      }

      completedCount++;
      setProgress({ current: completedCount, total: queue.length });

      // Small cooldown between requests to avoid provider spikes
      if (i < queue.length - 1 && !controller.signal.aborted) {
        await new Promise(r => setTimeout(r, 800));
      }
    }

    setRunning(false);
    abortControllerRef.current = null;
  }

  function handleStop() {
    abortControllerRef.current?.abort();
    setRunning(false);
  }

  function handleClose() {
    if (running) {
      if (!confirm('Proses bulk generate sedang berjalan. Yakin ingin menutup? Antrean akan dihentikan.')) return;
      handleStop();
    }
    dialog.current?.close();
  }

  const resolutionChoices = imageResolutionOptions(aspectRatio);
  const uncompletedCount = items.filter(i => !i.hasExisting).length;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <dialog
      ref={dialog}
      className="shot-dialog bulk-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="shot-dialog-layout">
        <header className="shot-dialog-header">
          <div className="agent-avatar">
            <Flash size={20} />
          </div>
          <div>
            <span>PRODUKSI MASSAL · {items.length} ITEM</span>
            <h2 id={titleId}>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Tutup dialog bulk"
            onClick={handleClose}
          >
            <CloseCircle size={20} />
          </button>
        </header>

        <section className="bulk-body">
          <div className="bulk-config-grid">
            <div className="bulk-config-field">
              <label htmlFor="bulk-ratio">Rasio Frame</label>
              <div className="generation-select">
                <select
                  id="bulk-ratio"
                  value={aspectRatio}
                  disabled={running}
                  onChange={e => handleRatioChange(e.target.value)}
                >
                  <option value="9:16">9:16 · Vertikal Storyboard (1080×1920)</option>
                  <option value="16:9">16:9 · Horizontal Layar Lebar (1920×1080)</option>
                  <option value="1:1">1:1 · Square Master (1024×1024)</option>
                  <option value="4:3">4:3 · Standard</option>
                  <option value="3:4">3:4 · Potret</option>
                </select>
                <ArrowDown2 size={13} aria-hidden="true" />
              </div>
            </div>

            <div className="bulk-config-field">
              <label htmlFor="bulk-resolution">Resolusi Target</label>
              <div className="generation-select">
                <select
                  id="bulk-resolution"
                  value={resolution}
                  disabled={running}
                  onChange={e => setResolution(e.target.value)}
                >
                  {resolutionChoices.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ArrowDown2 size={13} aria-hidden="true" />
              </div>
            </div>

            <div className="bulk-config-field">
              <label htmlFor="bulk-quality">Kualitas Gambar</label>
              <div className="generation-select">
                <select
                  id="bulk-quality"
                  value={quality}
                  disabled={running}
                  onChange={e => setQuality(e.target.value as '1K' | '2K')}
                >
                  <option value="1K">HD · 1K (Standar Produksi)</option>
                  <option value="2K">Ultra · 2K (Detail Tinggi)</option>
                </select>
                <ArrowDown2 size={13} aria-hidden="true" />
              </div>
            </div>

            <div className="bulk-config-field">
              <label htmlFor="bulk-scope">Cakupan Target</label>
              <div className="generation-select">
                <select
                  id="bulk-scope"
                  value={filterScope}
                  disabled={running}
                  onChange={e => handleScopeChange(e.target.value as 'all' | 'missing')}
                >
                  <option value="missing">Hanya yang belum ada ({uncompletedCount} item)</option>
                  <option value="all">Semua item ({items.length} item)</option>
                </select>
                <ArrowDown2 size={13} aria-hidden="true" />
              </div>
            </div>
          </div>

          <div className="bulk-items-section">
            <div className="bulk-items-header">
              <strong>Daftar Item ({selectedIds.size} dipilih dari {items.length})</strong>
              <div className="bulk-items-actions">
                <button type="button" disabled={running} onClick={selectAll}>
                  Pilih Semua
                </button>
                <span>·</span>
                <button type="button" disabled={running} onClick={selectNone}>
                  Batal Pilih
                </button>
              </div>
            </div>

            <ul className="bulk-items-list" role="list">
              {items.map(item => {
                const isSelected = selectedIds.has(item.id);
                const itemStatus = statuses[item.id];
                return (
                  <li
                    key={item.id}
                    className={`bulk-item-row ${isSelected ? 'selected' : ''} ${itemStatus?.status || ''}`}
                    onClick={() => toggleItem(item.id)}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={running}
                      aria-label={`${isSelected ? 'Batalkan pilihan' : 'Pilih'} ${item.label}`}
                      onChange={() => toggleItem(item.id)}
                      onClick={e => e.stopPropagation()}
                    />
                    <div className="bulk-item-info">
                      <strong>{item.label}</strong>
                      {item.sublabel && <span>{item.sublabel}</span>}
                    </div>

                    <div className="bulk-item-status-pill">
                      {itemStatus?.status === 'running' ? (
                        <span className="status-running">
                          <Refresh2 size={12} className="spin" />
                          <span>Memproses…</span>
                        </span>
                      ) : itemStatus?.status === 'completed' ? (
                        <span className="status-completed">
                          <TickCircle size={13} />
                          <span>Selesai</span>
                        </span>
                      ) : itemStatus?.status === 'failed' ? (
                        <span className="status-failed" title={itemStatus.error}>
                          <Warning2 size={13} />
                          <span>Gagal</span>
                        </span>
                      ) : item.hasExisting ? (
                        <span className="status-existing">
                          <Gallery size={12} />
                          <span>Sudah ada</span>
                        </span>
                      ) : (
                        <span className="status-pending">Menunggu</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

        </section>

        {running && (
          <div className="bulk-progress-slot">
            <div className="bulk-progress-panel" role="status" aria-live="polite">
              <div className="bulk-progress-header">
                <span className="bulk-progress-label">
                  Memproses {progress.current} dari {progress.total} item…
                </span>
                <span className="bulk-progress-pct">
                  {Math.round((progress.current / (progress.total || 1)) * 100)}%
                </span>
              </div>
              <div
                className="bulk-progress-bar"
                role="progressbar"
                aria-label="Progres bulk generate"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.current}
              >
                <div
                  className="bulk-progress-fill"
                  style={{ width: `${(progress.current / (progress.total || 1)) * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}

        <footer className="shot-dialog-footer bulk-footer">
          <div className="bulk-footer-info">
            <span>
              Format rasio <strong>{aspectRatio}</strong> ({resolution}) · Kualitas <strong>{quality}</strong>
            </span>
          </div>
          <div className="bulk-footer-actions">
            {running ? (
              <button type="button" className="text-button stop-button" onClick={handleStop}>
                <Stop size={14} />
                <span>Hentikan</span>
              </button>
            ) : (
              <button type="button" className="text-button" onClick={handleClose}>
                Batal
              </button>
            )}

            <button
              type="button"
              className="primary-button bulk-start-button"
              disabled={running || selectedIds.size === 0}
              onClick={() => void startBulkGeneration()}
            >
              <Flash size={15} />
              <span>{running ? 'Sedang Memproses…' : `Mulai Generate (${selectedIds.size} Image)`}</span>
            </button>
          </div>
        </footer>
      </div>
    </dialog>,
    document.body
  );
}
