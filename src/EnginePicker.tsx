import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown2, Routing, Setting2 } from 'iconsax-reactjs';
import { defaultEngines } from './drado-api';
import type { Engine, EngineCatalog, Engines } from './drado-api';
import { useMedia } from './media';

export function EnginePicker({
  value,
  catalog,
  disabled,
  saving,
  onChange,
  onConfigureOmniroute,
}: {
  value: Engines;
  catalog: EngineCatalog | null;
  disabled: boolean;
  saving: boolean;
  onChange: (engines: Engines) => Promise<void>;
  onConfigureOmniroute?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const { jobs } = useMedia();
  const mediaBusy = jobs.some(job => job.status === 'running');
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  async function change(kind: keyof Engines, engine: Engine) {
    setError('');
    try { await onChange({ ...value, [kind]: engine }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Gagal menyimpan engine.'); }
  }
  return <div className="engine-picker" ref={root} onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}>
    <button ref={trigger} type="button" className="hermes-skills-trigger engine-picker-trigger" aria-label="Pilih engine produksi" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(current => !current)}><Setting2 size={14} /><span>Engine</span><ArrowDown2 size={11} /></button>
    {open && <section className="engine-picker-panel" id={panelId} aria-label="Pilihan engine produksi"><header><strong>Engine produksi</strong><span>Script, image, dan video dapat memakai engine berbeda.</span></header>
      {(['script', 'image', 'video'] as const).map(kind => {
        const title = kind === 'script' ? 'Script & prompt' : kind === 'image' ? 'Image & master asset' : 'Video';
        const fallbackOptions = kind === 'script'
          ? [{ id: 'hermes' as const, label: 'ChatGPT via Hermes', available: false }, { id: 'gemini' as const, label: 'Gemini via API', available: false }, { id: 'omniroute' as const, label: 'Omniroute', available: false }]
          : kind === 'image'
          ? [{ id: 'hermes' as const, label: 'ChatGPT via Hermes', available: false }, { id: 'gemini' as const, label: 'Gemini via API', available: false }, { id: 'omniroute' as const, label: 'Omniroute', available: false }, { id: 'hanoman' as const, label: 'Hanoman (Google Flow)', available: false }]
          : [{ id: 'gemini' as const, label: 'Gemini Omni Flash', available: false }, { id: 'hanoman' as const, label: 'Hanoman (Google Flow)', available: false }, { id: 'minimax_h3' as const, label: 'MiniMax H3', available: false }];
        const optionsList = catalog?.[kind] || fallbackOptions;
        const currentVal = value[kind] || (kind === 'video' ? 'gemini' : defaultEngines[kind]);
        return (
          <label key={kind}>
            {title}
            <span className="engine-select">
              <select value={currentVal} disabled={disabled || saving || mediaBusy || !catalog} onChange={event => void change(kind, event.target.value as Engine)}>
                {optionsList.map(engine => (
                  <option key={engine.id} value={engine.id} disabled={!engine.available}>
                    {engine.label}{!engine.available ? ' · Belum siap' : ''}
                  </option>
                ))}
              </select>
              <ArrowDown2 size={13} aria-hidden="true" />
            </span>
            <small>{catalog?.[kind]?.find(engine => engine.id === currentVal)?.model || 'Memuat konfigurasi…'}</small>
          </label>
        );
      })}
      <p>{value.video === 'minimax_h3' ? 'Video memakai MiniMax H3. Frame awal dikirim bila tersedia; master karakter yang tampak pada shot tetap dikirim. Storyboard tidak dikirim.' : value.image === 'hanoman' && (value.video || 'gemini') === 'hanoman' ? 'Image & Video memakai Hanoman (antrean Google Flow diproses bergantian).' : value.image === 'hanoman' ? `Image memakai Hanoman (Google Flow). Video memakai ${(value.video || 'gemini') === 'hanoman' ? 'Hanoman' : 'Gemini Omni Flash'}.` : (value.video || 'gemini') === 'hanoman' ? `Image memakai ${value.image === 'omniroute' ? 'OmniRoute' : value.image === 'hermes' ? 'Hermes' : 'Gemini'}. Video memakai Hanoman (Google Flow).` : value.image === 'omniroute' ? `Image memakai OmniRoute (${catalog?.image.find(e => e.id === 'omniroute')?.model || 'model pilihan'}). Video memakai Gemini Omni Flash.` : 'Video memakai Gemini Omni Flash. Image Hermes memakai login ChatGPT di Hermes.'}</p>
      {onConfigureOmniroute && <button type="button" className="engine-config-btn" onClick={() => { setOpen(false); onConfigureOmniroute(); }}><Routing size={13} /><span>Konfigurasi OmniRoute…</span></button>}
      {saving && <p role="status">Menyimpan pilihan…</p>}
      {error && <p className="generate-error" role="alert">{error}</p>}
    </section>}
  </div>;
}
