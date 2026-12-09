import { useEffect, useRef, useState } from 'react';
import { ArrowDown2 } from 'iconsax-reactjs';
import { api } from './drado-api';
import type { Lighting } from './drado-api';

type DirectorSkill = { name: string; title?: string; description?: string; available: boolean };
const maxSelectedSkills = 5;

export function SuperDirectorPicker({ value, lighting, disabled, saving, onChange }: { value: string[]; lighting: Lighting; disabled: boolean; saving: boolean; onChange: (value: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [skills, setSkills] = useState<DirectorSkill[]>([]);
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api<{ superDirectorSkills: DirectorSkill[] }>('/skills', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setSkills(data.superDirectorSkills.filter(skill => skill.title)); setError(''); } })
      .catch(() => { if (!controller.signal.aborted) setError('Daftar skill belum bisa dimuat.'); });
    return () => controller.abort();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [open]);
  const label = `${value.length ? `Drado Director · ${value.length} skill` : 'Drado Director · Otomatis'}${lighting === 'horror' ? ' + Horror' : ''}`;
  return <div className="super-director-picker" ref={root}>
    <button type="button" className="super-director-trigger" disabled={disabled || saving} aria-haspopup="true" aria-expanded={open} aria-label="Pilih skill Drado Director" onClick={() => setOpen(current => !current)}>{label}<ArrowDown2 size={12} aria-hidden="true" /></button>
    {open && <div className="super-director-panel" role="group" aria-label="Pilihan skill Drado Director">
      <strong>Skill Drado Director</strong><p>Pilih hingga 5 skill untuk arahan cerita dan visual. Berlaku pada permintaan berikutnya.</p>
      {lighting === 'horror' && <p role="status"><b>Hitchcock Suspense & Horror aktif otomatis.</b> Mengatur dread, ancaman di luar frame, informasi penonton, waktu scare, dan rasa aman semu. Tidak memakai slot pilihan manual.</p>}
      <label className="director-option"><input type="radio" name="super-director-mode" checked={!value.length} disabled={disabled || saving} onChange={() => onChange([])} /><span><b>Otomatis</b><small>Drado memilih skill yang sesuai dengan cerita.</small></span></label>
      <div className="director-option-heading">PILIH MANUAL · {value.length}/{maxSelectedSkills}</div>
      {error && <p role="alert" className="director-error">{error}</p>}
      {!skills.length && !error && <p>Memuat daftar skill…</p>}
      {skills.map(skill => <label key={skill.name} className="director-option" title={skill.description}>
        <input type="checkbox" checked={value.includes(skill.name)} disabled={disabled || saving || !skill.available || value.length >= maxSelectedSkills && !value.includes(skill.name)} onChange={() => onChange(value.includes(skill.name) ? value.filter(name => name !== skill.name) : [...value, skill.name])} />
        <span><b>{skill.title}</b><small>{skill.description}{!skill.available ? ' · Belum tersedia di backend.' : ''}</small></span>
      </label>)}
      {saving && <p role="status">Menyimpan pilihan skill…</p>}
    </div>}
  </div>;
}
