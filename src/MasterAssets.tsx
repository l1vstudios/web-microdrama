import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Box, ArrowRight, CloseCircle, Flash, Gallery } from 'iconsax-reactjs';
import { CopyButton, Markdown } from './Markdown';
import { GenerateActions } from './GenerateActions';
import { useMedia, mediaUrl } from './media';
import { promptCopyText } from './shot-output';
import type { MasterAsset } from './shot-output';
import { BulkImageModal } from './BulkImageModal';
import type { BulkItem } from './BulkImageModal';
function UploadMasterButton({ asset, messageId }: { asset: MasterAsset; messageId: string }) {
  const { uploadMaster } = useMedia();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file || uploading) return;
    setError('');
    if (file.size > 20 * 1024 * 1024) { setError('Ukuran gambar maksimal 20 MB.'); return; }
    setUploading(true);
    try { await uploadMaster(messageId, asset.id, file); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Upload gagal.'); }
    finally { setUploading(false); }
  }
  return <span className="master-upload-control">
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void upload(file); }} />
    <button type="button" className="shot-table-prompt" disabled={uploading} onClick={() => input.current?.click()}>{uploading ? 'Mengunggah…' : 'Upload gambar'}</button>
    {error && <small className="master-upload-error" role="alert">{error}</small>}
  </span>;
}
export function MasterAssetsTable({ assets, messageId }: { assets: MasterAsset[]; messageId: string }) {
  const [selected, setSelected] = useState<MasterAsset | null>(null);
  const [variant, setVariant] = useState('0');
  const [bulkOpen, setBulkOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null); const titleId = useId();
  const media = useMedia();

  const bulkItems: BulkItem[] = useMemo(() => {
    return assets
      .filter(a => a.prompts.length > 0)
      .map(asset => {
        const promptObj = asset.prompts[0];
        const targetId = `asset:${asset.id}:0`;
        const existing = media.jobs.some(
          j => j.messageId === messageId && j.assetId === asset.id && j.kind === 'image' && j.status === 'completed' && (/(?:^|:)(?:master|0)$/i.test(j.targetId) || j.targetId === asset.id)
        );
        return {
          id: `master-${asset.id}`,
          label: `${asset.id} (${asset.kind})`,
          sublabel: promptObj?.label || 'Master image',
          prompt: promptObj?.content || '',
          targetId,
          assetId: asset.id,
          hasExisting: existing,
        };
      });
  }, [assets, media.jobs, messageId]);

  useEffect(() => { if (selected && !dialog.current?.open) dialog.current?.showModal(); else if (!selected && dialog.current?.open) dialog.current.close(); }, [selected]);
  const current = selected?.prompts.find(p => p.id === variant);
  const content = variant === 'notes' ? selected?.notes || '' : current?.content || '';
  return <section className="shot-output master-output" aria-label="Master assets">
    <div className="shot-output-heading">
      <div className="shot-heading-main">
        <div className="shot-heading-title">
          <Box size={16} />
          <strong>Master assets</strong>
          <span className="shot-count-badge">{assets.length} asset</span>
        </div>
        {bulkItems.length > 0 && (
          <div className="shot-heading-actions">
            <button
              type="button"
              className="shot-table-bulk-btn"
              onClick={() => setBulkOpen(true)}
              title="Generate semua master image sekaligus"
            >
              <Flash size={13} />
              <span>Bulk Generate Master</span>
            </button>
          </div>
        )}
      </div>
      <p className="shot-heading-subtitle">Upload gambar master sendiri, buka prompt per item, atau buat gambar secara massal.</p>
    </div>
    <div className="shot-table-scroll" role="region" aria-label="Daftar master assets" tabIndex={0}><table className="shot-table master-table"><caption className="sr-only">Master karakter, lokasi, dan properti.</caption><thead><tr><th scope="col">Asset</th><th scope="col">Jenis</th><th scope="col">Prompt</th><th scope="col">Hasil</th><th scope="col">Aksi</th></tr></thead><tbody>{assets.map(asset => {
      const image = media.jobs.filter(j => j.messageId === messageId && j.assetId === asset.id && j.kind === 'image' && j.status === 'completed' && (/(?:^|:)(?:master|0)$/i.test(j.targetId) || j.targetId === asset.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const busy = media.jobs.some(j => j.messageId === messageId && j.assetId === asset.id && j.status === 'running');
      return <tr key={asset.id}><th scope="row" className="master-asset-id"><code>{asset.id}</code></th><td>{asset.kind}</td><td>{asset.prompts.length} prompt</td><td>{image?.url ? <button type="button" className="master-thumbnail" onClick={() => { setVariant(image.targetId.split(':').at(-1) || '0'); setSelected(asset); }} aria-label={`Lihat hasil ${asset.id}`}><img src={mediaUrl(image.url)} alt={asset.id} /></button> : <span className="master-status">{busy ? 'Generating…' : 'Belum dibuat'}</span>}</td><td><div className="master-row-actions"><UploadMasterButton asset={asset} messageId={messageId} /><button type="button" className="shot-table-prompt" aria-haspopup="dialog" onClick={() => { setVariant('0'); setSelected(asset); }} aria-label={`Buka master ${asset.id}`}><Gallery size={13} />Prompt & generate<ArrowRight size={12} /></button></div></td></tr>;
    })}</tbody></table></div>
    <dialog ref={dialog} className="shot-dialog" aria-labelledby={titleId} onClose={() => setSelected(null)} onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      {selected && <div className="shot-dialog-layout"><header className="shot-dialog-header"><div className="agent-avatar"><Box size={20} /></div><div><span>MASTER ASSET · {selected.kind.toUpperCase()}</span><h2 id={titleId} className="master-dialog-title">{selected.id}</h2><p>Upload gambar master atau buat gambar dari prompt.</p><UploadMasterButton asset={selected} messageId={messageId} /></div><button type="button" className="icon-button" aria-label="Tutup master asset" onClick={() => dialog.current?.close()}><CloseCircle size={20} /></button></header>
      <div className="master-variants" aria-label="Jenis prompt master">{selected.prompts.map(p => <button type="button" key={p.id} className={variant === p.id ? 'active' : ''} aria-pressed={variant === p.id} onClick={() => setVariant(p.id)}>{p.label}</button>)}{selected.notes && <button type="button" className={variant === 'notes' ? 'active' : ''} aria-pressed={variant === 'notes'} onClick={() => setVariant('notes')}>Warna & profil suara</button>}</div>
      <section className="shot-prompt-panel"><div className="shot-prompt-label"><span>{variant === 'notes' ? 'CATATAN MASTER' : 'NANO BANANA PRO — '+current?.label.toUpperCase()}</span><CopyButton text={promptCopyText(content)} label="Salin prompt" /></div>{current && <GenerateActions key={`${selected.id}-${variant}`} kind="image" prompt={content} messageId={messageId} targetId={`asset:${selected.id}:${variant}`} assetId={selected.id} />}<div className="markdown"><Markdown content={content} /></div></section>
      <footer className="shot-dialog-footer"><span>Gambar dibuat melalui engine image yang dipilih pada proyek.</span><button type="button" onClick={() => dialog.current?.close()}>Selesai</button></footer></div>}
    </dialog>
    <BulkImageModal
      open={bulkOpen}
      onClose={() => setBulkOpen(false)}
      items={bulkItems}
      messageId={messageId}
      title="Bulk Generate Master Assets"
      subtitle="Pilih rasio dan resolusi untuk generate semua master asset sekaligus."
      defaultRatio="1:1"
    />
  </section>;
}
