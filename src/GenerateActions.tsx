import { useRef, useState } from 'react';
import { Gallery, VideoPlay, Refresh2, DocumentDownload, ArrowDown2 } from 'iconsax-reactjs';
import { useMedia, mediaUrl } from './media';
import { promptCopyText } from './shot-output';
import { costLabel } from './cost';
import { useGenerationSettings, imageResolutionOptions, defaultAspectRatioForPrompt } from './generation-settings';
import { minimaxSpeakingPair, minimaxCharacterName } from './minimax-eyeline';
import { minimaxSamplingProgress } from './minimax-sampling-progress';
export function GenerateActions({ kind, prompt, duration, messageId, targetId, assetId, showResult = true }: { kind: 'image' | 'video'; prompt: string; duration?: number; messageId: string; targetId: string; assetId?: string; showResult?: boolean }) {
  const media = useMedia(); const lock = useRef(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const fallbackRatio = defaultAspectRatioForPrompt(targetId, prompt);
  const { settings, update } = useGenerationSettings(media.sessionId, messageId, targetId, fallbackRatio, Boolean(assetId));
  const [pending, setPending] = useState(false); const [uploading, setUploading] = useState(false); const [error, setError] = useState('');
  const jobs = media.jobs.filter(j => j.messageId === messageId && j.targetId === targetId && j.kind === kind).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const result = jobs[0]; const busy = result?.status === 'running' || result?.engine === 'minimax_h3' && ['pending', 'preparing', 'uploading'].includes(result.driveStatus || '') || pending || uploading;
  const h3Video = kind === 'video' && media.videoEngine === 'minimax_h3';
  const h3PromptSeconds = Number(/^\s*(?:DURATION|DURASI|CLIP_DURATION)\s*:\s*(2|4|6|8|10)\s*(?:s|seconds|detik)?\b/im.exec(promptCopyText(prompt))?.[1]) || (duration && [2, 4, 6, 8, 10].includes(duration) ? duration : undefined);
  const h3StageLabel = result?.engine === 'minimax_h3' && result.driveStatus === 'uploading' ? 'Mengunggah ke Drive…'
    : result?.engine === 'minimax_h3' && ['pending', 'preparing'].includes(result.driveStatus || '') ? 'Menyiapkan MP4…'
    : result?.engine === 'minimax_h3' && result.providerStatus === 'completed' && result.status === 'running' ? 'Menyiapkan MP4…' : '';
  const h3Sampling = result?.engine === 'minimax_h3' && result.status === 'running'
    ? minimaxSamplingProgress(result.providerStatus, result.providerProgress, result.providerSampleStep, result.providerSampleTotal) : undefined;
  const h3FirstFrame = h3Video ? media.jobs.find(job => job.messageId === messageId && job.targetId === `${targetId}:keyframe` && job.kind === 'image' && job.status === 'completed' && job.aspectRatio === '9:16') : undefined;
  const h3Cast = /^\s*CAST\s*:\s*([^\n]+)/im.exec(promptCopyText(prompt))?.[1];
  const h3CharacterIds = h3Video ? [...new Set((h3Cast || promptCopyText(prompt)).match(/\bCHAR_[A-Z0-9_]+\b/g) || [])] : [];
  const h3MasterIds = h3CharacterIds.filter(id => media.jobs.some(job => job.assetId === id && job.kind === 'image' && job.status === 'completed' && (/(?:^|:)(?:master|0)$/i.test(job.targetId) || job.targetId === id)));
  const h3Pair = h3Video ? minimaxSpeakingPair(prompt) : undefined;
  const legacyOmniPrompt = h3Video && /^\s*OMNI(?:\s+FLASH)?\s*[—–:-]\s*(?:TEXT-TO-VIDEO|VIDEO\s+PROMPT)\b/im.test(promptCopyText(prompt));
  const aspectRatio = h3Video ? '9:16' : settings.aspectRatio;
  const storyboardVideo = kind === 'video' && media.workflow === 'storyboard';
  const image = media.jobs.find(j => j.messageId === messageId && j.targetId === targetId && j.kind === 'image' && j.status === 'completed' && j.aspectRatio === aspectRatio);
  const storyboardImage = kind === 'image' && /^shot:\d+$/.test(targetId) && /\bSTORYBOARD_ID:\s*STORYBOARD_EP\d+_C\d+_01\b/i.test(prompt);
  const cleanFirstFrame = kind === 'image' && /^shot:\d+:keyframe$/.test(targetId);
  const hanomanUploadUnsupported = kind === 'video' && media.videoEngine === 'hanoman' && image?.source === 'upload';
  const hanomanShot = targetId.startsWith('shot:') && (kind === 'image' ? media.imageEngine : media.videoEngine) === 'hanoman';
  async function generate() {
    if (lock.current || busy) return; lock.current = true; setPending(true); setError('');
    const text = promptCopyText(prompt);
    try {
      const seedText = settings.h3Seed.trim();
      if (h3Video && seedText && (!/^\d+$/.test(seedText) || !Number.isSafeInteger(Number(seedText)))) throw new Error('Seed H3 harus bilangan bulat 0 atau lebih, atau dikosongkan untuk acak.');
      await media.generate({ kind, messageId, targetId, assetId, prompt: text, aspectRatio,
        ...(hanomanShot ? { manualFlowMasters: settings.manualFlowMasters } : {}),
        ...(kind === 'video' ? { resolution: settings.resolution,
          ...(h3Video ? { h3Crf: settings.h3Crf, ...(seedText ? { seed: Number(seedText) } : {}) } : {}),
          ...(!h3Video && media.videoEngine === 'gemini' && duration && [2, 4, 6, 8, 10].includes(duration) ? { seconds: duration as 2 | 4 | 6 | 8 | 10 } : {})
        } : { imageSize: settings.imageSize, size: settings.imageResolution }) });
    }
    catch (err) { setError((err as Error).message); } finally { lock.current = false; setPending(false); }
  }
  async function uploadStoryboard(file?: File) {
    if (!file || busy) return;
    setError('');
    if (file.size > 20 * 1024 * 1024) { setError('Ukuran storyboard maksimal 20 MB.'); return; }
    setUploading(true);
    try { await media.uploadStoryboard(messageId, targetId, prompt, file); update({ aspectRatio: '9:16' }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Upload storyboard gagal.'); }
    finally { setUploading(false); }
  }
  async function uploadFirstFrame(file?: File) {
    if (!file || busy) return;
    setError(''); setUploading(true);
    try { await media.uploadKeyframe(messageId, targetId.replace(/:keyframe$/, ''), prompt, file); update({ aspectRatio: '9:16' }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Upload frame awal gagal.'); }
    finally { setUploading(false); }
  }
  async function recoverVideo() {
    if (!result?.providerReference || busy || lock.current) return;
    lock.current = true; setPending(true); setError('');
    try { await media.recoverVideo(result.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Gagal melanjutkan video MiniMax.'); }
    finally { lock.current = false; setPending(false); }
  }
  const resolutionChoices = imageResolutionOptions(settings.aspectRatio);
  return <section className="generate-actions" aria-label={`Generate ${kind}`}>
    <div className="generation-options">
      <label>Rasio frame<span className="generation-select"><select value={aspectRatio} disabled={busy || h3Video} onChange={event => update({ aspectRatio: event.target.value })}>{(assetId ? ['1:1', '9:16', '16:9', '4:3', '3:4'] : ['9:16', '16:9']).map(ratio => <option value={ratio} key={ratio}>{ratio}{ratio === '9:16' ? ' · Vertikal' : ratio === '16:9' ? ' · Horizontal' : ''}</option>)}</select><ArrowDown2 size={14} aria-hidden="true" /></span></label>
      {kind === 'image' && <label>Resolusi gambar<span className="generation-select"><select value={settings.imageResolution || resolutionChoices[0]?.value} disabled={busy} onChange={event => update({ imageResolution: event.target.value })}>{resolutionChoices.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</select><ArrowDown2 size={14} aria-hidden="true" /></span></label>}
      {h3Video && <label>Durasi H3<span className="generation-duration">{result?.status === 'running' && result.seconds ? `${result.seconds} detik · job berjalan` : h3PromptSeconds ? `${h3PromptSeconds} detik · dari prompt` : 'Otomatis dari aksi & dialog'}</span></label>}
      {kind === 'video' && <label>Resolusi video<span className="generation-select"><select value={settings.resolution} disabled={busy} onChange={event => update({ resolution: event.target.value as '720p' | '1080p' })}><option value="720p">{h3Video ? '720p · 768×1344' : '720p'}</option><option value="1080p">{h3Video ? '1080p · langsung 1088×1920' : '1080p'}</option></select><ArrowDown2 size={14} aria-hidden="true" /></span></label>}
      {h3Video && <label>Sampling model<span className="generation-duration">8 steps · Euler · CFG 1</span></label>}
      {h3Video && <label>Kualitas MP4<span className="generation-select"><select value={settings.h3Crf} disabled={busy} onChange={event => update({ h3Crf: Number(event.target.value) as 18 | 20 | 23 })}><option value={18}>Detail · CRF 18</option><option value={20}>Seimbang · CRF 20</option><option value={23}>File kecil · CRF 23</option></select><ArrowDown2 size={14} aria-hidden="true" /></span></label>}
      {h3Video && <label>Seed (opsional)<input className="generation-number" type="text" inputMode="numeric" pattern="[0-9]*" value={settings.h3Seed} disabled={busy} placeholder="Acak" onChange={event => update({ h3Seed: event.target.value })} /></label>}
    </div>
    {h3Video && <p className="generate-note">1080p dikirim langsung ke job H3 sebagai 1088×1920, tanpa upscale. Render ini lebih berat daripada 768×1344 dan belum divalidasi pada server ini. Sampling 8 langkah/CFG 1 dikunci model; CRF hanya mengurangi artefak kompresi MP4. Perintah fully_preserved pada pratinjau mengarahkan model, bukan jaminan kesamaan piksel.</p>}
    {hanomanShot && <label className="hanoman-master-check"><input type="checkbox" checked={settings.manualFlowMasters} disabled={busy} onChange={event => update({ manualFlowMasters: event.target.checked })} /><span><strong>Sudah membuat master karakter</strong><small>Centang jika master karakter CHAR_* sudah ada di proyek Google Flow dengan nama ID yang sama. Lokasi dan properti tanpa gambar master mengikuti deskripsi prompt.</small></span></label>}
    <div className="generate-actions-bar"><button type="button" className="generate-button" disabled={busy || !media.sessionId || !prompt.trim() || (kind === 'video' && !h3Video && !image) || (h3Video && (!h3CharacterIds.length || h3MasterIds.length !== h3CharacterIds.length)) || hanomanUploadUnsupported || legacyOmniPrompt} onClick={() => void generate()}>{busy ? <Refresh2 size={15} className="spin" /> : kind === 'image' ? <Gallery size={15} /> : <VideoPlay size={15} />}{uploading ? 'Mengunggah…' : h3StageLabel || (busy ? 'Generating…' : `Generate ${kind === 'image' ? 'Image' : 'Video'}`)}</button>{(storyboardImage || cleanFirstFrame) && <><input ref={uploadInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void (cleanFirstFrame ? uploadFirstFrame(file) : uploadStoryboard(file)); }} /><button type="button" className="shot-table-prompt" disabled={busy} onClick={() => uploadInput.current?.click()}>{cleanFirstFrame ? "Upload frame awal" : "Upload storyboard"}</button></>}<span>{kind === 'image' ? media.imageEngine === 'hermes' ? 'ChatGPT Image via Hermes' : media.imageEngine === 'omniroute' ? 'Omniroute Image' : media.imageEngine === 'hanoman' ? 'Hanoman Image (Google Flow)' : 'Gemini Image API' : media.videoEngine === 'hanoman' ? 'Hanoman Video (Google Flow)' : media.videoEngine === 'minimax_h3' ? `MiniMax H3 · ${h3FirstFrame ? 'frame awal + master karakter' : 'master karakter'}` : 'Gemini Omni Flash API'}</span></div>
    {h3Video && <p className={h3CharacterIds.length && h3MasterIds.length === h3CharacterIds.length ? 'generate-note' : 'generate-error'} role="status">{h3CharacterIds.length ? <>{h3FirstFrame ? 'Picture 1: clean first frame. ' : 'Tanpa frame awal: '} {h3CharacterIds.map((id, index) => `Picture ${index + (h3FirstFrame ? 2 : 1)}: wajah ${id}`).join('; ')}. Master siap {h3MasterIds.length}/{h3CharacterIds.length}. Storyboard tidak dikirim.{!h3FirstFrame && ' Komposisi awal akan dibuat MiniMax dari prompt dan master karakter.'}</> : 'Tambahkan CAST CHAR_* pada prompt dan upload minimal satu master karakter untuk generate MiniMax.'}</p>}
    {h3Video && h3FirstFrame?.url && <div className="generate-anchor"><img src={mediaUrl(h3FirstFrame.url)} alt="Frame awal yang akan dikirim ke MiniMax H3" /><span>Periksa frame awal: mulut pembicara tertutup dan {h3Pair ? `${minimaxCharacterName(h3Pair.speaker)} menatap wajah ${minimaxCharacterName(h3Pair.addressee)}` : 'pembicara menatap lawan bicara'}. Jika masih melihat meja atau kamera, buat atau upload ulang frame awal sebelum generate video.</span></div>}
    {kind === 'video' && !h3Video && !image && <p className="generate-note">{storyboardVideo ? `Generate atau upload lembar storyboard lima panel dengan rasio ${aspectRatio} terlebih dahulu sebagai referensi video.` : `Generate gambar shot dengan rasio ${aspectRatio} terlebih dahulu sebagai frame awal video.`}</p>}
    {legacyOmniPrompt && <p className="generate-note">Prompt ini masih untuk Omni Flash. Pilih output MiniMax H3 lalu minta Drado membuat ulang prompt video shot ini.</p>}
    {kind === 'video' && !h3Video && image?.url && !result && <div className="generate-anchor"><img src={mediaUrl(image.url)} alt={storyboardVideo ? 'Storyboard referensi shot' : 'Frame awal shot'} /><span>{storyboardVideo ? 'Lembar storyboard ini akan dipakai sebagai referensi video.' : 'Keyframe shot ini akan dipakai sebagai frame awal video.'}</span></div>}
    {hanomanUploadUnsupported && <p className="generate-note">Untuk Hanoman, gambar harus ada di Google Flow.</p>}
    {(error || media.error) && <p className="generate-error" role="alert">{error || media.error}</p>}
    {result?.status === 'running' && <p className="generate-note" role="status">{result.awaitingConfirmation ? 'Prompt sudah dikirim. Konfirmasi di modal saat storyboard selesai di Google Flow.' : `Sedang memproses melalui ${result.engine === 'hermes' ? 'Hermes' : result.engine === 'omniroute' ? 'Omniroute' : result.engine === 'hanoman' ? 'Hanoman (Google Flow)' : result.engine === 'minimax_h3' ? 'MiniMax H3' : 'Gemini API'}. Dialog boleh ditutup; proses tetap berjalan.`}</p>}
    {h3Sampling && <div className="h3-sampling" role="status" aria-live="polite">
      <div className="h3-sampling-heading"><strong>Sampling {h3Sampling.estimated ? '≈' : ''}{h3Sampling.step}/{h3Sampling.total}</strong><span>{result?.providerStatus === 'completed' ? 'Sampling selesai; menyiapkan MP4' : result?.providerStatus === 'queued' ? 'Menunggu giliran GPU' : result?.providerSampleStep !== undefined && !h3Sampling.estimated ? 'Langkah asli dari log GPU' : h3Sampling.estimated ? `Perkiraan dari progres server ${Math.round(h3Sampling.percent)}%` : result?.providerReference ? 'Menunggu data progres dari GPU' : 'Mengirim referensi ke server'}</span></div>
      <div className={`h3-sampling-track${result?.providerStatus === 'in_progress' && !h3Sampling.estimated ? ' h3-sampling-waiting' : ''}`} role="progressbar" aria-label="Progres sampling MiniMax H3" aria-valuemin={0} aria-valuemax={h3Sampling.total} aria-valuenow={h3Sampling.step} aria-valuetext={`${h3Sampling.estimated ? 'Perkiraan ' : ''}${h3Sampling.step} dari ${h3Sampling.total} langkah`}><span style={{ width: `${h3Sampling.percent}%` }} /></div>
    </div>}
    {result?.status === 'running' && result.engine === 'minimax_h3' && result.providerReference && <p className="generate-note" role="status">{result.providerStatus === 'completed' ? 'MP4 siap di server GPU. Menyiapkan unggahan ke Google Drive.' : result.providerStatus === 'queued' ? 'Job MiniMax masuk antrean server.' : `MiniMax sedang membuat video${result.providerProgress ? ` · ${result.providerProgress}%` : ''}.`} ID server: <code>{result.providerReference}</code></p>}
    {result?.status === 'failed' && <p className="generate-error" role="alert">{result.error}</p>}
    {result?.status === 'failed' && result.engine === 'minimax_h3' && result.providerReference && !/HTTP (?:400|404|422)|timeline guides require base H3/i.test(result.error || '') && <div className="generate-actions-bar"><button type="button" className="shot-table-prompt" disabled={busy} onClick={() => void recoverVideo()}><Refresh2 size={14} />Lanjutkan job MiniMax</button><span>ID server: <code>{result.providerReference}</code></span></div>}
    {result?.status === 'completed' && result.engine === 'minimax_h3' && <div className="generate-note" role="status">{result.driveStatus === 'completed' ? <>MP4 tersimpan di Google Drive dalam subfolder <code>{result.providerReference}</code>. <a href={result.driveUrl} target="_blank" rel="noreferrer">Buka folder Drive</a></> : result.driveStatus === 'failed' ? <>MP4 siap di GPU, tetapi unggah Drive gagal: {result.driveError} <button type="button" className="shot-table-prompt" disabled={pending} onClick={() => void recoverVideo()}>Coba unggah lagi</button></> : result.driveStatus ? 'MP4 siap di GPU. Sedang mengunggah langsung ke Google Drive; Drado tidak mengunduh videonya.' : <>MP4 lama siap di GPU. <button type="button" className="shot-table-prompt" disabled={pending} onClick={() => void recoverVideo()}>Unggah ke Drive</button></>}</div>}
    {result?.status === 'completed' && result.warning && <p className="generate-note" role="status">{result.warning}</p>}
    {showResult && result?.status === 'completed' && result.engine !== 'minimax_h3' && result.url && (() => {
      const fileExt = result.filename?.split('.').pop() || (kind === 'image' ? 'jpg' : 'mp4');
      const storyboardId = kind === 'image' ? /\bSTORYBOARD_ID:\s*(STORYBOARD_EP\d+_C\d+_01)\b/i.exec(prompt)?.[1] : undefined;
      const downloadFileName = assetId
        ? `${assetId}${targetId.includes(':') && !targetId.endsWith(':master') ? `_${targetId.split(':').pop()}` : ''}.${fileExt}`
        : targetId.startsWith('shot:')
        ? `${storyboardId || `shot_${targetId.split(':')[1]}_${kind}`}.${fileExt}`
        : result.filename || `${kind}.${fileExt}`;
      return <div className="generate-result">{kind === 'image' ? <img src={mediaUrl(result.url)} alt={assetId ? `Hasil ${assetId}` : 'Hasil gambar shot'} /> : <video key={result.id} src={mediaUrl(result.url)} controls preload="metadata" playsInline />}<div><span>{result.source === 'upload' ? 'Upload · ' : result.engine === 'hermes' ? 'Hermes · ' : result.engine === 'omniroute' ? 'Omniroute · ' : result.engine === 'hanoman' ? 'Hanoman · ' : 'Gemini · '}{result.model}<small className="generate-result-cost">{result.aspectRatio}{kind === 'image' && result.imageSize ? ` · ${result.imageSize === '1K' ? 'HD · 1K' : result.imageSize}` : ''}{result.width && result.height ? ` · ${result.width}×${result.height}` : ''}{result.upscaled ? ' · Upscale' : ''}{kind === 'video' ? ` · ${result.resolution || '720p'}` : ''}</small><small className="generate-result-cost">{result.source === 'upload' ? 'Tanpa biaya generasi' : <>{result.cost?.status === 'estimated' ? 'Estimasi ' : 'Biaya: '}{costLabel(result.cost)}</>}</small></span><a href={`${mediaUrl(result.url)}?download=1`} download={downloadFileName}><DocumentDownload size={14} />Unduh {kind === 'image' ? 'gambar' : 'video'}</a></div></div>;
    })()}
  </section>;
}
