import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseCircle, Eye, EyeSlash, Gallery, Refresh2, Routing, TickCircle, Warning2 } from 'iconsax-reactjs';
import { api, json } from './drado-api';
import type { OmnirouteConfig, OmnirouteModelOption, OmnirouteModelsResponse, OmnirouteTestResult } from './drado-api';

const DEFAULT_IMAGE_MODEL = 'antigravity/gemini-3.1-flash-image';
const POPULAR_IMAGE_MODELS = [
  { id: 'antigravity/gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image (Rekomendasi)' },
  { id: 'aihorde/Flux.1-Schnell fp8 (Compact)', label: 'Flux.1 Schnell' },
  { id: 'aihorde/SDXL 1.0', label: 'SDXL 1.0' },
  { id: 'aihorde/Juggernaut XL', label: 'Juggernaut XL' },
];

export function OmnirouteModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [testResult, setTestResult] = useState<OmnirouteTestResult | null>(null);

  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('DRADO-COMBO');
  const [imageModel, setImageModel] = useState(DEFAULT_IMAGE_MODEL);
  const [availableImageModels, setAvailableImageModels] = useState<OmnirouteModelOption[]>([]);
  const [source, setSource] = useState<'db' | 'env'>('env');
  const [updatedAt, setUpdatedAt] = useState<string | undefined>();
  const [showApiKey, setShowApiKey] = useState(false);

  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    else if (!open && dialog.current?.open) dialog.current?.close();
  }, [open]);

  async function fetchModels(url: string, key: string) {
    if (!url.trim()) return;
    setLoadingModels(true);
    try {
      const res = await api<OmnirouteModelsResponse>(
        `/config/omniroute/models?baseUrl=${encodeURIComponent(url.trim())}&apiKey=${encodeURIComponent(key.trim())}`
      );
      if (res.ok && Array.isArray(res.imageModels)) {
        setAvailableImageModels(res.imageModels);
      }
    } catch {
      // Background loading error is non-blocking
    } finally {
      setLoadingModels(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError('');
      setSuccess('');
      setTestResult(null);
      try {
        const res = await api<{ config: OmnirouteConfig }>('/config/omniroute', { signal: controller.signal });
        if (cancelled) return;
        const currentUrl = res.config.baseUrl || '';
        const currentKey = res.config.apiKey || '';
        setBaseUrl(currentUrl);
        setApiKey(currentKey);
        setModel(res.config.model || 'DRADO-COMBO');
        setImageModel(res.config.imageModel || DEFAULT_IMAGE_MODEL);
        setSource(res.config.source);
        setUpdatedAt(res.config.updatedAt);

        if (currentUrl) {
          void fetchModels(currentUrl, currentKey);
        }
      } catch (err) {
        if (!cancelled && !controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Gagal memuat konfigurasi OmniRoute.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setTestResult(null);

    const cleanUrl = baseUrl.trim();
    if (cleanUrl) {
      try {
        new URL(cleanUrl);
      } catch {
        setError('Format Base URL tidak valid. Contoh: http://192.168.1.4:20128');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await api<{ config: OmnirouteConfig }>('/config/omniroute', {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: cleanUrl,
          apiKey: apiKey.trim(),
          model: model.trim() || 'DRADO-COMBO',
          imageModel: imageModel.trim() || DEFAULT_IMAGE_MODEL,
        }),
      });
      setBaseUrl(res.config.baseUrl || '');
      setApiKey(res.config.apiKey || '');
      setModel(res.config.model || 'DRADO-COMBO');
      setImageModel(res.config.imageModel || DEFAULT_IMAGE_MODEL);
      setSource(res.config.source);
      setUpdatedAt(res.config.updatedAt);
      setSuccess('Konfigurasi OmniRoute berhasil disimpan ke database!');
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setError('');
    setSuccess('');
    setTestResult(null);

    const cleanUrl = baseUrl.trim();
    if (!cleanUrl) {
      setError('Masukkan Base URL sebelum melakukan tes koneksi.');
      return;
    }

    try {
      new URL(cleanUrl);
    } catch {
      setError('Format Base URL tidak valid. Contoh: http://192.168.1.4:20128');
      return;
    }

    setTesting(true);
    try {
      const res = await api<OmnirouteTestResult>('/config/omniroute/test', json({
        baseUrl: cleanUrl,
        apiKey: apiKey.trim(),
      }));
      setTestResult(res);
      if (res.ok) {
        void fetchModels(cleanUrl, apiKey.trim());
      }
    } catch (err) {
      setTestResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi server OmniRoute.',
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleReset() {
    if (!confirm('Kembalikan konfigurasi OmniRoute ke nilai default dari file .env?')) return;
    setError('');
    setSuccess('');
    setTestResult(null);
    setSaving(true);
    try {
      const res = await api<{ config: OmnirouteConfig; message?: string }>('/config/omniroute', {
        method: 'DELETE',
      });
      setBaseUrl(res.config.baseUrl || '');
      setApiKey(res.config.apiKey || '');
      setModel(res.config.model || 'DRADO-COMBO');
      setImageModel(res.config.imageModel || DEFAULT_IMAGE_MODEL);
      setSource(res.config.source);
      setUpdatedAt(res.config.updatedAt);
      setSuccess('Konfigurasi dikembalikan ke default .env.');
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengembalikan konfigurasi.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="shot-dialog omniroute-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <div className="shot-dialog-layout">
        <header className="shot-dialog-header">
          <div className="agent-avatar">
            <Routing size={20} />
          </div>
          <div>
            <span>INTEGRASI MODEL & GATEWAY</span>
            <h2 id={titleId}>Konfigurasi OmniRoute</h2>
            <p>Atur Base URL, API Key, model script, serta model gambar OmniRoute lalu simpan ke database.</p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Tutup dialog konfigurasi"
            onClick={() => dialog.current?.close()}
          >
            <CloseCircle size={20} />
          </button>
        </header>

        <section className="omniroute-body">
          {loading ? (
            <div className="omniroute-loading" role="status">
              <Refresh2 size={24} className="spin" />
              <span>Memuat konfigurasi OmniRoute…</span>
            </div>
          ) : (
            <form id="omniroute-form" onSubmit={handleSave} className="omniroute-form">
              <div className="omniroute-status-bar">
                <span className={`omniroute-source-badge ${source}`}>
                  <span className="tiny-status-dot" />
                  {source === 'db' ? 'Tersimpan di Database' : 'Default dari .env'}
                </span>
                {updatedAt && (
                  <span className="omniroute-updated-at">
                    Diperbarui: {new Date(updatedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                )}
              </div>

              <div className="omniroute-field">
                <label htmlFor="omniroute-base-url">
                  <strong>Base URL</strong>
                  <span>Endpoint host OmniRoute (mendukung port dan path)</span>
                </label>
                <input
                  id="omniroute-base-url"
                  type="text"
                  value={baseUrl}
                  onChange={e => setBaseUrl(e.target.value)}
                  placeholder="http://localhost:20128"
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <small>Contoh: <code>http://localhost:20128</code> atau <code>http://192.168.1.4:20128</code></small>
              </div>

              <div className="omniroute-field">
                <label htmlFor="omniroute-api-key">
                  <strong>API Key</strong>
                  <span>Kunci autentikasi Bearer token untuk server OmniRoute</span>
                </label>
                <div className="omniroute-input-wrap">
                  <input
                    id="omniroute-api-key"
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={e => setApiKey(e.target.value)}
                    placeholder="sk-..."
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="omniroute-toggle-key"
                    onClick={() => setShowApiKey(v => !v)}
                    aria-label={showApiKey ? 'Sembunyikan API key' : 'Tampilkan API key'}
                    tabIndex={-1}
                  >
                    {showApiKey ? <EyeSlash size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <small>Bearer token diteruskan pada header HTTP Authorization.</small>
              </div>

              <div className="omniroute-field">
                <div className="omniroute-field-header">
                  <label htmlFor="omniroute-image-model">
                    <strong>Model Gambar (Image Model)</strong>
                    <span>Model untuk generate image & master asset</span>
                  </label>
                  {baseUrl && (
                    <button
                      type="button"
                      className="omniroute-fetch-models-btn"
                      disabled={loadingModels || !baseUrl.trim()}
                      onClick={() => void fetchModels(baseUrl, apiKey)}
                      title="Perbarui daftar model gambar dari server OmniRoute"
                    >
                      <Refresh2 size={12} className={loadingModels ? 'spin' : ''} />
                      <span>{loadingModels ? 'Memuat model…' : 'Muat model dari server'}</span>
                    </button>
                  )}
                </div>
                <div className="omniroute-model-input-row">
                  <input
                    id="omniroute-image-model"
                    type="text"
                    value={imageModel}
                    onChange={e => setImageModel(e.target.value)}
                    list="omniroute-image-models-list"
                    placeholder={DEFAULT_IMAGE_MODEL}
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                  <datalist id="omniroute-image-models-list">
                    {availableImageModels.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name || m.id}
                      </option>
                    ))}
                    {POPULAR_IMAGE_MODELS.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div className="omniroute-chips-row">
                  <span className="omniroute-chips-label">Pilihan cepat:</span>
                  {POPULAR_IMAGE_MODELS.map(m => (
                    <button
                      type="button"
                      key={m.id}
                      className={`omniroute-chip ${imageModel === m.id ? 'active' : ''}`}
                      onClick={() => setImageModel(m.id)}
                    >
                      <Gallery size={11} />
                      <span>{m.id.split('/').pop()}</span>
                    </button>
                  ))}
                </div>
                <small>
                  Request gambar dikirim ke <code>/api/v1/images/generations</code> dengan format{' '}
                  <code>{`{ "model": "${imageModel || DEFAULT_IMAGE_MODEL}", "prompt": "...", "n": 1, "size": "1024x1024" }`}</code>.
                </small>
              </div>

              <div className="omniroute-field">
                <label htmlFor="omniroute-model">
                  <strong>Model Script / Prompt</strong>
                  <span>Nama model atau combo routing untuk pembuatan teks cerita</span>
                </label>
                <input
                  id="omniroute-model"
                  type="text"
                  value={model}
                  onChange={e => setModel(e.target.value)}
                  placeholder="DRADO-COMBO"
                  autoComplete="off"
                  spellCheck={false}
                />
                <small>Dipakai ketika engine Script & Prompt disetel ke OmniRoute.</small>
              </div>

              {testResult && (
                <div
                  className={`omniroute-test-banner ${testResult.ok ? 'success' : 'error'}`}
                  role="status"
                >
                  {testResult.ok ? (
                    <>
                      <TickCircle size={18} />
                      <div>
                        <strong>{testResult.message || 'Koneksi berhasil!'}</strong>
                        <p>
                          Latensi: {testResult.latencyMs ?? 0}ms
                          {testResult.modelsFound !== undefined ? ` · ${testResult.modelsFound} model ditemukan` : ''}
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <Warning2 size={18} />
                      <div>
                        <strong>Koneksi Gagal</strong>
                        <p>{testResult.error || 'Server tidak dapat dijangkau.'}</p>
                      </div>
                    </>
                  )}
                </div>
              )}

              {success && (
                <div className="omniroute-alert success" role="status">
                  <TickCircle size={16} />
                  <span>{success}</span>
                </div>
              )}

              {error && (
                <div className="omniroute-alert error" role="alert">
                  <Warning2 size={16} />
                  <span>{error}</span>
                </div>
              )}
            </form>
          )}
        </section>

        <footer className="shot-dialog-footer omniroute-footer">
          <div className="omniroute-footer-left">
            <button
              type="button"
              className="text-button test-conn-button"
              disabled={testing || saving || loading || !baseUrl.trim()}
              onClick={handleTest}
            >
              {testing ? <Refresh2 size={14} className="spin" /> : <Routing size={14} />}
              <span>{testing ? 'Menguji…' : 'Tes Koneksi'}</span>
            </button>
            {source === 'db' && (
              <button
                type="button"
                className="text-button reset-button"
                disabled={saving || loading || testing}
                onClick={handleReset}
              >
                Reset ke .env
              </button>
            )}
          </div>
          <div className="omniroute-footer-right">
            <button
              type="button"
              className="text-button"
              onClick={() => dialog.current?.close()}
            >
              Batal
            </button>
            <button
              type="submit"
              form="omniroute-form"
              className="primary-button"
              disabled={saving || loading}
            >
              {saving ? 'Menyimpan…' : 'Simpan ke Database'}
            </button>
          </div>
        </footer>
      </div>
    </dialog>,
    document.body
  );
}
