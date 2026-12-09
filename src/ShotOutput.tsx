import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowRight2 as ChevronRight, VideoPlay as Clapperboard, Clock as Clock3, VideoSquare as Film, Flash, Gallery as Image, CloseCircle as X, MessageText, Trash } from 'iconsax-reactjs';
import { CopyButton, Markdown } from './Markdown';
import { parseShotOutput, parseMasterAssets, promptCopyText, removeShotTable } from './shot-output';
import { GenerateActions } from './GenerateActions';
import { MasterAssetsTable } from './MasterAssets';
import type { Shot, MasterAsset } from './shot-output';
import { DialogueEditor } from './DialogueEditor';
import { useMedia } from './media';
import { BulkImageModal } from './BulkImageModal';
import type { BulkItem } from './BulkImageModal';
import { api, json } from './drado-api';
import { minimaxSpeakingPair, minimaxCharacterName } from './minimax-eyeline';

type Tab = 'image' | 'startFrame' | 'video' | 'dialogue' | 'notes';
function firstFramePrompt(shot: Shot): string {
  const episode = /\bEP\d+_C\d+\b/i.exec(shot.raw)?.[0];
  const pair = minimaxSpeakingPair(shot.video);
  const gazeLock = pair
    ? `FRAME ZERO EYELINE: ${minimaxCharacterName(pair.speaker)} faces ${minimaxCharacterName(pair.addressee)} with head and eyes already aimed at their face; ${minimaxCharacterName(pair.addressee)} looks back. Show both faces readable in a medium two-shot or real over-the-shoulder angle. Neither looks at the camera or down at the desk.`
    : 'FRAME ZERO EYELINE: The intended speaker and visible listener look at each other, not at the camera or down at a prop.';
  const preSpeechLock = 'FRAME ZERO MOMENT: Show the instant BEFORE the spoken line and any slam or forceful gesture. Speaker mouth closed, jaw relaxed enough for natural speech; both eyes open normally with aligned gaze and natural eyelids; hands poised before impact. These frame-zero rules override peak-action poses described elsewhere in the scene text.';
  const mediumLock = 'CAMERA DISTANCE: Medium shot or medium close-up only, eye level, waist-up or chest-up. No wide, distant, long, full-body or aerial framing. Cinematic photorealistic motivated lighting, natural skin texture. Exactly the intended people and props; no extras, duplicates or warped faces.';
  const mediumOnly = (text: string) => text
    .replace(/^\s*(?:CAMERA|FRAMING|SHOT)\s*:[^\n]*\b(?:wide|long|distant|full[- ]body|aerial|drone|pull\s*back|zoom\s*out)[^\n]*$/gim, 'CAMERA: Eye-level medium shot with readable faces.')
    .replace(/\b(?:extreme\s+close[- ]up|close[- ]up|wide|long|distant|full[- ]body|full[- ]length|establishing|aerial|drone)\s+(?:shot|view|angle|framing)\b/gi, 'medium shot');
  if (shot.startFrame) {
    const supplied = mediumOnly(promptCopyText(shot.startFrame));
    return `${episode && !supplied.includes(episode) ? `${episode}\n` : ''}${supplied}\n${preSpeechLock}\n${gazeLock}\n${mediumLock}`;
  }
  const ids = [...new Set((shot.video.match(/\b(?:CHAR|LOC|PROP)_[A-Z0-9_]+\b/g) || []))];
  const setup = mediumOnly(shot.video.split('\n').filter(line => /^(?:SCENE|START_STATE|ACTION|CAMERA|OTS_COVERAGE|VISUAL)\s*:/i.test(line.trim())).slice(0, 5).join('\n'));
  return `${episode ? `${episode}\n` : ''}CLEAN START FRAME — SHOT ${shot.number}\nCreate one native vertical 9:16 cinematic photorealistic film still at the exact beginning of this shot. Use the uploaded master images ${ids.map(id => `@${id}`).join(', ')} to preserve faces, hair, clothing, location and props. ${shot.number > 1 || episode && !/^EP0*1_C/i.test(episode) ? 'If a previous video end frame is attached, match its actor positions, eyelines, lighting and prop state; change only to the planned camera angle.' : ''}\n${setup || `Scene: ${shot.title}. Frame the actors at the start of the action.`}\n${preSpeechLock}\n${gazeLock}\nOne continuous full-frame scene, no panels, labels, subtitles, logos or visible text.\n${mediumLock}`;
}
export function ShotTable({ shots, messageId, messageContent }: { shots: Shot[]; messageId: string; messageContent: string }) {
  const hasStartFrames = shots.some(shot => Boolean(shot.startFrame) || /MINIMAX\s+H3\s*[—–:-]\s*VIDEO\s+PROMPT/i.test(shot.raw));
  const isStoryboard = shots.some(shot => /\bSTORYBOARD_(?:EP\d+_C\d+|ID\s*:)/i.test(`${shot.image}\n${shot.video}`));
  const { jobs, saveMessage, sessionId, videoEngine } = useMedia();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const deleteLock = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = shots.find(shot => shot.id === selectedId);
  const selectedAnchorId = selected ? jobs.find(job => job.messageId === messageId && job.targetId === `shot:${selected.number}${videoEngine === 'minimax_h3' ? ':keyframe' : ''}` && job.kind === 'image' && job.status === 'completed')?.id || '' : '';
  const selectedMasterKey = selected && videoEngine === 'minimax_h3' ? jobs.filter(job => job.kind === 'image' && job.status === 'completed' && job.assetId?.startsWith('CHAR_') && (/(?:^|:)(?:master|0)$/i.test(job.targetId) || job.targetId === job.assetId)).map(job => job.id).sort().join(',') : '';
  const [videoPreview, setVideoPreview] = useState<{ key: string; prompt: string; mode: string; reason?: string } | null>(null);
  const minimaxShot = Boolean(selected && /(?:^|\n)###\s+MINIMAX\s+H3\s*[—–:-]\s*VIDEO\s+PROMPT/i.test(selected.raw));
  const [tab, setTab] = useState<Tab>('image');
  const dialog = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  const tabId = useId();

  const bulkItems: BulkItem[] = useMemo(() => {
    return shots
      .filter(s => Boolean(s.image))
      .map(shot => {
        const existing = jobs.some(
          j => j.messageId === messageId && j.targetId === `shot:${shot.number}` && j.kind === 'image' && j.status === 'completed'
        );
        return {
          id: `shot-${shot.number}`,
          label: `Shot ${shot.number}: ${shot.title}`,
          sublabel: shot.timeRange || (shot.duration ? `${shot.duration} detik` : 'Keyframe image'),
          prompt: shot.image!,
          targetId: `shot:${shot.number}`,
          hasExisting: existing,
        };
      });
  }, [shots, jobs, messageId]);

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
    else if (!selected && dialog.current?.open) dialog.current.close();
  }, [selected]);
  const previewKey = selected ? `${sessionId}:${messageId}:${selected.id}:${selected.video}:${selected.duration}:${selectedAnchorId}:${selectedMasterKey}:${videoEngine}` : '';
  useEffect(() => {
    if (!selected?.video || !sessionId || !['gemini', 'minimax_h3'].includes(videoEngine)) return;
    const controller = new AbortController();
    api<{ prompt: string; mode: string; reason?: string }>(`/sessions/${sessionId}/media/prompt-preview`, {
      ...json({ messageId, targetId: `shot:${selected.number}`, prompt: promptCopyText(selected.video), imagePrompt: promptCopyText(selected.image), seconds: selected.duration, aspectRatio: '9:16' }),
      signal: controller.signal,
    }).then(result => { if (!controller.signal.aborted) setVideoPreview({ key: previewKey, ...result }); })
      .catch(error => { if (!controller.signal.aborted) setVideoPreview({ key: previewKey, prompt: selected.video, mode: 'LEGACY', reason: error instanceof Error ? error.message : 'Pratinjau gagal.' }); });
    return () => controller.abort();
  }, [previewKey, selected?.video, selected?.image, selected?.number, selected?.duration, sessionId, messageId, videoEngine]);
  const close = () => dialog.current?.close();
  const rawPrompt = tab === 'startFrame' && selected && minimaxShot ? firstFramePrompt(selected) : tab !== 'dialogue' ? selected?.[tab] || '' : '';
  const previewPending = tab === 'video' && ['gemini', 'minimax_h3'].includes(videoEngine) && Boolean(sessionId && selected?.video) && videoPreview?.key !== previewKey;
  const prompt = tab === 'video' && ['gemini', 'minimax_h3'].includes(videoEngine) ? previewPending ? '' : videoPreview?.prompt || rawPrompt : rawPrompt;
  const previousBoardId = prompt.match(/\bPREVIOUS_STORYBOARD_ID:\s*(STORYBOARD_[A-Z0-9_]+)/i)?.[1];
  async function deleteTable() {
    if (deleteLock.current) return;
    deleteLock.current = true; setDeleting(true); setDeleteError('');
    try { await saveMessage(messageId, messageContent, removeShotTable(messageContent, shots)); }
    catch (error) { setDeleteError(error instanceof Error ? error.message : 'Tabel gagal dihapus.'); }
    finally { deleteLock.current = false; setDeleting(false); }
  }
  return <section className="shot-output" aria-label="Shot produksi">
    <div className="shot-output-heading">
      <div className="shot-heading-main">
        <div className="shot-heading-title">
          <Clapperboard size={16} />
          <strong>Shot produksi</strong>
          <span className="shot-count-badge">{shots.length} shot</span>
        </div>
        <div className="shot-heading-actions">
          {bulkItems.length > 0 && (
            <button
              type="button"
              className="shot-table-bulk-btn"
              onClick={() => setBulkOpen(true)}
              title="Generate semua image shot sekaligus"
            >
              <Flash size={13} />
              <span>Bulk Generate Image</span>
            </button>
          )}
          <button
            type="button"
            className="shot-table-delete"
            disabled={deleting}
            aria-expanded={confirmDelete}
            onClick={() => { setConfirmDelete(!confirmDelete); setDeleteError(''); }}
          >
            <Trash size={13} />
            <span>Hapus tabel</span>
          </button>
        </div>
      </div>
      <p className="shot-heading-subtitle">Pilih shot untuk membuka prompt atau gunakan Bulk Generate untuk membuat semua sekaligus.</p>
    </div>
    {confirmDelete && <div className="shot-delete-confirm"><p>Hapus seluruh {shots.length} shot beserta prompt dalam tabel ini?</p><div><button type="button" disabled={deleting} onClick={() => { setConfirmDelete(false); setDeleteError(''); }}>Batal</button><button type="button" className="shot-delete-apply" disabled={deleting} onClick={() => void deleteTable()}>{deleting ? 'Menghapus…' : 'Hapus tabel'}</button></div></div>}
    {deleteError && <p className="generate-error shot-delete-error" role="alert">{deleteError}</p>}
    <div className="shot-table-scroll" role="region" aria-label="Daftar shot produksi" tabIndex={0}>
      <table className="shot-table">
        <caption className="sr-only">Daftar shot, adegan, durasi, waktu, dan prompt produksi.</caption>
        <thead><tr><th scope="col">Shot</th><th scope="col">Adegan</th><th scope="col">Durasi</th><th scope="col">Waktu</th><th scope="col">Prompt image</th>{hasStartFrames && <th scope="col">Frame awal Flow</th>}<th scope="col">Prompt video</th><th scope="col"><span className="sr-only">Aksi</span></th></tr></thead>
        <tbody>{shots.map(shot => {
          const open = (nextTab: Tab = shot.image ? 'image' : shot.video ? 'video' : 'notes') => { setTab(nextTab); setSelectedId(shot.id); };
          return <tr key={shot.id} className="shot-table-row" onClick={() => open()}>
            <th scope="row"><span className="shot-row-number">Shot {shot.number}</span></th>
            <td className="shot-row-title">{shot.title}</td>
            <td className="shot-row-duration">{shot.duration ? <span><Clock3 size={12} />{shot.duration} detik</span> : '—'}</td>
            <td className="shot-row-time">{shot.timeRange || '—'}</td>
            <td><button type="button" className="shot-table-prompt" disabled={!shot.image} aria-haspopup="dialog" aria-label={`Buka Nano Banana Pro Shot ${shot.number}`} onClick={e => { e.stopPropagation(); open('image'); }}><Image size={13} />{shot.image ? 'Prompt' : 'Belum ada'}</button></td>
            {hasStartFrames && <td><button type="button" className="shot-table-prompt" disabled={!shot.startFrame && !/MINIMAX\s+H3/i.test(shot.raw)} aria-haspopup="dialog" aria-label={`Buka frame awal Shot ${shot.number}`} onClick={e => { e.stopPropagation(); open('startFrame'); }}><Image size={13} />{shot.startFrame || /MINIMAX\s+H3/i.test(shot.raw) ? 'Buat frame' : 'Belum ada'}</button></td>}
            <td><button type="button" className="shot-table-prompt" disabled={!shot.video} aria-haspopup="dialog" aria-label={`Buka ${/MINIMAX\s+H3/i.test(shot.raw) ? 'MiniMax H3' : 'Omni Flash'} Shot ${shot.number}`} onClick={e => { e.stopPropagation(); open('video'); }}><Film size={13} />{shot.video ? 'Prompt' : 'Belum ada'}</button></td>
            <td><button type="button" className="shot-table-open" aria-haspopup="dialog" aria-label={`Buka prompt Shot ${shot.number}: ${shot.title}`} onClick={e => { e.stopPropagation(); open(); }}>Buka<ArrowRight size={13} /></button></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <dialog ref={dialog} className="shot-dialog" aria-labelledby={labelId} onClose={() => setSelectedId(null)} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      {selected && <div className="shot-dialog-layout"><header className="shot-dialog-header"><div className="agent-avatar"><Clapperboard size={20} /></div><div><span>PROMPT PRODUKSI{selected.duration ? ` · ${selected.duration} DETIK` : ''}</span><h2 id={labelId}>Shot {selected.number}</h2><p>{selected.title}</p></div><button type="button" className="icon-button" onClick={close} aria-label="Tutup prompt shot"><X size={20} /></button></header>
        <div className="shot-tabs" role="tablist" aria-label="Jenis prompt" onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault(); const tabs: Tab[] = ['image', 'startFrame', 'video', 'dialogue', ...(selected.notes ? ['notes' as const] : [])];
          if (!selected.startFrame && !minimaxShot) tabs.splice(tabs.indexOf('startFrame'), 1);
          const index = tabs.indexOf(tab); const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
          setTab(tabs[next]); document.getElementById(`${tabId}-${tabs[next]}`)?.focus();
        }}>{([{ id: 'image', label: isStoryboard ? 'Storyboard' : 'Prompt image', sub: isStoryboard ? 'Rencana 5 panel' : 'Gambar shot', icon: Image }, ...((selected.startFrame || minimaxShot) ? [{ id: 'startFrame', label: minimaxShot ? 'Frame awal H3' : 'Frame awal Flow', sub: 'Satu gambar bersih', icon: Image }] : []), { id: 'video', label: minimaxShot ? 'MiniMax H3' : 'Omni Flash', sub: 'Video prompt', icon: Film }, { id: 'dialogue', label: 'Dialog', sub: 'Edit ucapan karakter', icon: MessageText }, ...(selected.notes ? [{ id: 'notes', label: 'Catatan shot', sub: 'Blocking & continuity', icon: Clapperboard }] : [])] as const).map(item => <button type="button" role="tab" id={`${tabId}-${item.id}`} aria-selected={tab === item.id} aria-controls={`${tabId}-panel`} tabIndex={tab === item.id ? 0 : -1} className={tab === item.id ? 'active' : ''} key={item.id} onClick={() => setTab(item.id as Tab)}><item.icon size={16} /><span>{item.label}<small>{item.sub}</small></span></button>)}</div>
        <section className="shot-prompt-panel" role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-${tab}`} tabIndex={0}>
          <div hidden={tab !== 'dialogue'}><DialogueEditor key={`${messageId}:${selected.number}`} shot={selected} messageId={messageId} messageContent={messageContent} /></div>
          {tab !== 'dialogue' && <><div className="shot-prompt-label"><span>{tab === 'image' ? isStoryboard ? 'NANO BANANA PRO — 5-PANEL STORYBOARD REFERENCE' : 'NANO BANANA PRO — IMAGE KEYFRAME' : tab === 'startFrame' ? 'CLEAN START FRAME — NANO BANANA PRO' : tab === 'video' ? minimaxShot ? 'MINIMAX H3 — VIDEO PROMPT' : 'OMNI FLASH — VIDEO PROMPT' : 'CATATAN SHOT'}{selected.timeRange ? ` · ${selected.timeRange}` : ''}</span>{prompt && <CopyButton text={promptCopyText(prompt)} label={tab === 'notes' ? 'Salin catatan' : 'Salin prompt'} />}</div>{previewPending ? <p className="generate-note" role="status">Menyusun pratinjau prompt video…</p> : prompt ? <>{(tab === 'image' || tab === 'video' || tab === 'startFrame') && <GenerateActions key={`${selected.number}-${tab}`} kind={tab === 'startFrame' ? 'image' : tab} prompt={rawPrompt} duration={tab === 'video' ? selected.duration : undefined} messageId={messageId} targetId={`shot:${selected.number}${tab === 'startFrame' ? ':keyframe' : ''}`} />}{tab === 'video' && videoPreview?.key === previewKey && videoPreview.reason && <p className="generate-note">{videoEngine === 'minimax_h3' ? 'Pratinjau MiniMax: ' : 'Prompt asli digunakan: '}{videoPreview.reason}</p>}{tab === 'image' && /STORYBOARD_ID:\s*STORYBOARD_/i.test(prompt) && <p className="generate-note">{previousBoardId ? <>Sebelum membuat gambar ini di Flow, periksa hasil <strong>{previousBoardId}</strong> lalu pilih gambar yang benar sebagai chip referensi. Jika gambar sebelumnya salah, perbaiki dahulu.</> : <>Di Flow, pilih chip master karakter, lokasi, dan properti yang sudah benar.</>} {minimaxShot ? 'Storyboard hanya panduan; MiniMax memakai frame awal bila tersedia.' : 'Gunakan lembar lima panel sebagai referensi video.'}</p>}{tab === 'startFrame' && <p className="generate-note">Salin prompt ini ke pembuat gambar di Flow, pilih master yang sesuai, lalu simpan satu gambar 9:16 tanpa panel atau tulisan.</p>}{tab === 'video' && isStoryboard && <p className="generate-note">{minimaxShot ? 'MiniMax memakai clean first frame bila tersedia, ditambah crop wajah master karakter yang tampak. Tanpa frame awal, MiniMax memakai master karakter saja. Storyboard tidak dikirim.' : 'Gunakan lembar storyboard lima panel pada mode reference-to-video. Periksa kesinambungan Panel 5 shot sebelumnya dengan Panel 1 shot ini sebelum lanjut.'}</p>}<div className="markdown"><Markdown content={prompt} /></div></> : <div className="shot-missing"><Clapperboard size={25} /><p>Prompt {tab === 'image' ? 'image' : tab === 'startFrame' ? 'frame awal Flow' : tab === 'video' ? 'video' : 'catatan shot'} belum ada dalam jawaban ini.</p><span>Minta Drado melengkapi prompt untuk Shot {selected.number} lewat percakapan.</span></div>}</>}
        </section>
        <footer className="shot-dialog-footer"><span>{tab === 'image' ? isStoryboard ? minimaxShot ? 'Storyboard hanya panduan; frame awal MiniMax opsional.' : 'Generate atau upload storyboard untuk referensi video.' : 'Generate gambar atau salin prompt ke Flow.' : tab === 'startFrame' ? 'Buat atau upload satu gambar bersih 9:16 untuk MiniMax.' : tab === 'video' ? minimaxShot ? 'MiniMax memakai frame awal bila ada, atau master karakter yang sudah diunggah.' : isStoryboard ? 'Gunakan storyboard sebagai referensi video.' : 'Gunakan keyframe gambar saat membuat video.' : tab === 'dialogue' ? 'Dialog tersimpan digunakan pada generate berikutnya.' : 'Pertahankan kontinuitas antarshot.'}</span><button type="button" onClick={close}>Selesai</button></footer>
      </div>}
    </dialog>
    <BulkImageModal
      open={bulkOpen}
      onClose={() => setBulkOpen(false)}
      items={bulkItems}
      messageId={messageId}
      title="Bulk Generate Shot Images"
      subtitle="Pilih rasio dan resolusi untuk generate semua keyframe shot sekaligus."
      defaultRatio="9:16"
    />
  </section>;
}

export function DirectorOutput({ content, messageId = '' }: { content: string; messageId?: string }) {
  const parts = useMemo(() => parseShotOutput(content), [content]);
  type Group = { type: 'markdown'; content: string } | { type: 'shots'; shots: Shot[] } | { type: 'assets'; assets: MasterAsset[] };
  const groups: Group[] = [];
  for (const part of parts) {
    if (part.type === 'shot') {
      const last = groups.at(-1);
      if (last?.type === 'shots') last.shots.push(part.shot);
      else groups.push({ type: 'shots', shots: [part.shot] });
    } else for (const master of parseMasterAssets(part.content)) {
      if (master.type === 'markdown') { if (master.content.trim()) groups.push(master); }
      else {
        const last = groups.at(-1);
        if (last?.type === 'assets') last.assets.push(master.asset);
        else groups.push({ type: 'assets', assets: [master.asset] });
      }
    }
  }
  return <>{groups.map((group, i) => group.type === 'shots' ? <ShotTable key={i} shots={group.shots} messageId={messageId} messageContent={content} /> : group.type === 'assets' ? <MasterAssetsTable key={i} assets={group.assets} messageId={messageId} /> : group.content.length > 1200 && groups.some(g => g.type !== 'markdown') && !/\n[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|/.test(group.content) ? <details className="shot-supporting-notes" key={i}><summary><Clapperboard size={15} /><span>Catatan produksi</span><ChevronRight size={15} /></summary><div className="markdown"><Markdown content={group.content} /></div></details> : <div className="markdown" key={i}><Markdown content={group.content} /></div>)}</>;
}
