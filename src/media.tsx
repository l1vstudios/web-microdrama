import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, json } from './drado-api';
import type { MediaCost } from './cost';
import type { Engine, Message, Session } from './drado-api';
export type MediaJob = { id: string; messageId: string; targetId: string; assetId?: string; kind: 'image' | 'video'; status: 'running' | 'completed' | 'failed'; awaitingConfirmation?: boolean; engine?: Engine; source?: 'upload'; model: string; aspectRatio: string; resolution?: '720p' | '1080p'; seconds?: number; seed?: number; h3Crf?: 18 | 20 | 23; imageSize?: '1K' | '2K'; size?: string; width?: number; height?: number; upscaled?: boolean; url?: string; filename?: string; error?: string; warning?: string; createdAt: string; cost?: MediaCost; providerReference?: string; providerStatus?: 'queued' | 'in_progress' | 'completed'; providerProgress?: number; providerSampleStep?: number; providerSampleTotal?: number; driveStatus?: 'pending' | 'preparing' | 'uploading' | 'completed' | 'failed'; driveError?: string; driveCopyId?: number; driveUrl?: string };
type GenerateInput = { messageId: string; targetId: string; assetId?: string; kind: 'image' | 'video'; prompt: string; aspectRatio: string; resolution?: '720p' | '1080p'; seconds?: 2 | 4 | 5 | 6 | 8 | 10; seed?: number; h3Crf?: 18 | 20 | 23; imageSize?: '1K' | '2K'; size?: string; manualFlowMasters?: boolean };
type State = { imageEngine: Engine; videoEngine: Engine; workflow: 'default' | 'storyboard'; jobs: MediaJob[]; error: string; sessionId: string; generate: (input: GenerateInput) => Promise<void>; recoverVideo: (mediaId: string) => Promise<void>; uploadMaster: (messageId: string, assetId: string, file: File) => Promise<MediaJob>; uploadStoryboard: (messageId: string, targetId: string, prompt: string, file: File) => Promise<MediaJob>; uploadKeyframe: (messageId: string, targetId: string, prompt: string, file: File) => Promise<MediaJob>; deleteMessage: (messageId: string, expectedContent: string) => Promise<void>; saveMessage: (messageId: string, expectedContent: string, content: string) => Promise<void> };
const Context = createContext<State>({ imageEngine: 'gemini', videoEngine: 'gemini', workflow: 'default', jobs: [], error: '', sessionId: '', deleteMessage: async () => { throw new Error('Buka proyek terlebih dahulu.'); }, generate: async () => { throw new Error('Buka proyek terlebih dahulu.'); }, recoverVideo: async () => { throw new Error('Buka proyek terlebih dahulu.'); }, uploadMaster: async () => { throw new Error('Buka proyek terlebih dahulu.'); }, uploadStoryboard: async () => { throw new Error('Buka proyek terlebih dahulu.'); }, uploadKeyframe: async () => { throw new Error('Buka proyek terlebih dahulu.'); }, saveMessage: async () => { throw new Error('Buka proyek terlebih dahulu.'); } });
export const useMedia = () => useContext(Context);
export const mediaUrl = (url: string) => `${(import.meta.env?.VITE_API_URL || '').replace(/\/$/, '')}${url}`;
function HanomanConfirmDialog({ confirming, error, onYes, onNo }: { confirming: boolean; error: string; onYes: () => void; onNo: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); return () => { if (element?.open) element.close(); }; }, []);
  return <dialog ref={dialog} className="hanoman-confirm-dialog" aria-labelledby="hanoman-confirm-title" onCancel={event => { event.preventDefault(); onNo(); }}><h2 id="hanoman-confirm-title">Storyboard sudah berhasil dibuat?</h2><p>Periksa hasil di Google Flow dan biarkan jendela Flow tetap terbuka. Jika sudah selesai, pilih Ya untuk mengambil hasil dan mengganti namanya sesuai STORYBOARD_ID. Hanoman tidak akan mengirim prompt lagi.</p>{error && <p className="generate-error" role="alert">{error}</p>}<div className="hanoman-confirm-actions"><button type="button" disabled={confirming} onClick={onNo}>Belum</button><button type="button" className="hanoman-confirm-primary" disabled={confirming} onClick={onYes}>{confirming ? 'Memproses…' : 'Ya, sudah berhasil'}</button></div></dialog>;
}
export function MediaProvider({ sessionId, imageEngine = 'gemini', videoEngine = 'gemini', workflow = 'default', children, onMessageUpdated, onMessageDeleted }: { sessionId: string; imageEngine?: Engine; videoEngine?: Engine; workflow?: 'default' | 'storyboard'; children: ReactNode; onMessageDeleted?: (session: Session, messageId: string) => void; onMessageUpdated?: (message: Message, sessionId: string, updatedAt: string) => void }) {
  const [jobs, setJobs] = useState<MediaJob[]>([]); const [error, setError] = useState('');
  const [dismissedConfirmation, setDismissedConfirmation] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [confirmationError, setConfirmationError] = useState('');
  const selected = useRef(sessionId); selected.current = sessionId;
  const jobsSession = useRef(sessionId);
  const root = `/sessions/${sessionId}/media`;
  useEffect(() => {
    jobsSession.current = sessionId; setJobs([]); setError(''); if (!sessionId) return;
    const controller = new AbortController();
    api<{ jobs: MediaJob[] }>(root, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setJobs(data.jobs); }).catch(err => { if (!controller.signal.aborted) setError(`Restart backend dengan bun run bridge untuk mengaktifkan generate. ${err.message}`); });
    return () => controller.abort();
  }, [root, sessionId]);
  const busy = jobs.some(j => j.status === 'running' || j.engine === 'minimax_h3' && ['pending', 'preparing', 'uploading'].includes(j.driveStatus || ''));
  useEffect(() => {
    if (!sessionId || !busy) return;
    let cancelled = false; let pending = false;
    const timer = setInterval(async () => {
      if (pending) return; pending = true;
      try { const data = await api<{ jobs: MediaJob[] }>(root); if (!cancelled && selected.current === sessionId) { setJobs(data.jobs); setError(''); } }
      catch (err) { if (!cancelled) setError((err as Error).message); }
      finally { pending = false; }
    }, 2500);
    return () => { cancelled = true; clearInterval(timer); };
  }, [busy, root, sessionId]);
  async function generate(input: GenerateInput) {
    const response = await api<{ job: MediaJob }>(root, json(input));
    if (selected.current === sessionId) { setJobs(current => [response.job, ...current.filter(j => j.id !== response.job.id)]); setError(''); }
  }
  async function recoverVideo(mediaId: string) {
    const response = await api<{ job: MediaJob }>(`${root}/${mediaId}/recover`, json({}));
    if (selected.current === sessionId) { setJobs(current => [response.job, ...current.filter(job => job.id !== mediaId)]); setError(''); }
  }
  async function uploadMaster(messageId: string, assetId: string, file: File) {
    const form = new FormData();
    form.set('messageId', messageId);
    form.set('assetId', assetId);
    form.set('file', file);
    const response = await api<{ job: MediaJob }>(`${root}/masters/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
    if (selected.current === sessionId) { setJobs(current => [response.job, ...current.filter(job => job.id !== response.job.id)]); setError(''); }
    return response.job;
  }
  async function uploadStoryboard(messageId: string, targetId: string, prompt: string, file: File) {
    const form = new FormData();
    form.set('messageId', messageId);
    form.set('targetId', targetId);
    form.set('prompt', prompt);
    form.set('file', file);
    const response = await api<{ job: MediaJob }>(`${root}/storyboards/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
    if (selected.current === sessionId) { setJobs(current => [response.job, ...current.filter(job => job.id !== response.job.id)]); setError(''); }
    return response.job;
  }
  async function uploadKeyframe(messageId: string, targetId: string, prompt: string, file: File) {
    const form = new FormData();
    form.set('messageId', messageId);
    form.set('targetId', targetId);
    form.set('prompt', prompt);
    form.set('file', file);
    const response = await api<{ job: MediaJob }>(`${root}/keyframes/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
    if (selected.current === sessionId) { setJobs(current => [response.job, ...current.filter(job => job.id !== response.job.id)]); setError(''); }
    return response.job;
  }
  async function deleteMessage(messageId: string, expectedContent: string) {
    const data = await api<{ session: Session }>(`/sessions/${sessionId}/messages/${messageId}`, { method: 'DELETE', body: JSON.stringify({ expectedContent }) });
    if (selected.current === sessionId) setJobs(current => current.filter(job => job.messageId !== messageId));
    onMessageDeleted?.(data.session, messageId);
  }
  async function saveMessage(messageId: string, expectedContent: string, content: string) {
    const data = await api<{ message: Message; updatedAt: string }>(`/sessions/${sessionId}/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ expectedContent, content }) });
    onMessageUpdated?.(data.message, sessionId, data.updatedAt);
  }
  const waitingJob = jobsSession.current === sessionId ? jobs.find(job => job.engine === 'hanoman' && job.kind === 'image' && job.status === 'running' && job.awaitingConfirmation) : undefined;
  async function confirmStoryboard() {
    if (!waitingJob || confirming) return;
    setConfirming(true); setConfirmationError('');
    try {
      const response = await api<{ job: MediaJob }>(`${root}/${waitingJob.id}/confirm`, json({}));
      setJobs(current => current.map(job => job.id === waitingJob.id ? response.job : job));
      setDismissedConfirmation('');
    } catch (cause) { setConfirmationError((cause as Error).message); }
    finally { setConfirming(false); }
  }
  return <Context.Provider value={{ imageEngine, videoEngine, workflow, jobs: jobsSession.current === sessionId ? jobs : [], error: jobsSession.current === sessionId ? error : '', sessionId, generate, recoverVideo, uploadMaster, uploadStoryboard, uploadKeyframe, deleteMessage, saveMessage }}>
    {children}
    {waitingJob && dismissedConfirmation !== waitingJob.id && <HanomanConfirmDialog confirming={confirming} error={confirmationError} onYes={() => void confirmStoryboard()} onNo={() => { setDismissedConfirmation(waitingJob.id); setConfirmationError(''); }} />}
    {waitingJob && dismissedConfirmation === waitingJob.id && <button type="button" className="hanoman-confirm-reminder" onClick={() => setDismissedConfirmation('')}>Storyboard sudah selesai? Konfirmasi untuk rename</button>}
  </Context.Provider>;
}
