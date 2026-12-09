import { describe, expect, test } from 'bun:test';
import { parseMasterAssets, parseShotOutput, promptCopyText } from '../src/shot-output';
import type { Shot } from '../src/shot-output';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DirectorOutput } from '../src/ShotOutput';
import { extractDialogue } from '../src/prompt-dialogue';
const shot = (number: string, image = 'IMAGE CONTENT', video = 'VIDEO CONTENT') => `## ${number} — 00:00–00:06 | 6s | Rania confronts Arya\n\nBlocking awal.\n\n### NANO BANANA PRO — IMAGE KEYFRAME\n\n\`\`\`text\n${image}\n\`\`\`\n\n### OMNI FLASH — VIDEO PROMPT\n\n\`\`\`text\n${video}\n\`\`\`\n\n`;
const shots = (value: string) => parseShotOutput(value).filter(p => p.type === 'shot').map(p => (p as { shot: Shot }).shot);
describe('Drado shot output', () => {
  test('keeps a same-level location master prompt inside its asset card', () => {
    const source = `### ASSET NAME FOR FLOW: LOC_RUMAH_RUANG_TAMU_01
### NANO BANANA PRO — HD 4-PANEL LOCATION MASTER SHEET
\`\`\`text
Create a reusable location master for @LOC_RUMAH_RUANG_TAMU_01, with a fixed room layout and daylight direction.
\`\`\`

### ASSET NAME FOR FLOW: PROP_BUKU_01
### NANO BANANA PRO — PROP MASTER
\`\`\`text
Create a reusable prop master for @PROP_BUKU_01, a single worn school exercise book.
\`\`\`

## S01 — 00:00–00:06 | 6s | Ruang tamu
### NANO BANANA PRO — 5-PANEL STORYBOARD REFERENCE
\`\`\`text
The room is visible.
\`\`\``;
    const assets = parseShotOutput(source).flatMap(part => part.type === 'markdown' ? parseMasterAssets(part.content).filter(item => item.type === 'asset').map(item => item.asset) : []);
    expect(assets.map(asset => asset.id)).toEqual(['LOC_RUMAH_RUANG_TAMU_01', 'PROP_BUKU_01']);
    expect(promptCopyText(assets[0].prompts[0].content)).toContain('fixed room layout');
    expect(promptCopyText(assets[1].prompts[0].content)).toContain('worn school exercise book');
    expect(assets[0].prompts[0].content).not.toContain('PROP_BUKU_01');
  });
  test('pairs each image and video with the correct shot', () => {
    const result = shots(shot('S01', 'IMAGE ONE', 'VIDEO ONE') + shot('S02', 'IMAGE TWO', 'VIDEO TWO'));
    expect(result).toHaveLength(2);
    expect(result[0].image).toContain('IMAGE ONE'); expect(result[0].video).toContain('VIDEO ONE');
    expect(result[1].image).toContain('IMAGE TWO'); expect(result[1].video).toContain('VIDEO TWO');
    expect(result[0].image).not.toContain('VIDEO ONE'); expect(result[0].video).not.toContain('IMAGE TWO');
    expect(result[0].duration).toBe(6); expect(result[0].title).toBe('Rania confronts Arya');
    expect(result[0].timeRange).toBe('00:00–00:06'); expect(result[0].notes).toBe('Blocking awal.');
  });
  test('shows the repaired H3 video duration instead of the old storyboard clock', () => {
    const source = '## S01 — 00:00–00:06 | 6s | Konflik\n### MINIMAX H3 — VIDEO PROMPT\n```text\nDURATION: 2s\nSCENE: CHAR_A_01 turns.\n```';
    const result = shots(source)[0];
    expect(result.duration).toBe(2);
    expect(result.timeRange).toBeUndefined();
    expect(result.raw).toBe(source);
  });
  test('preserves master assets, preface, epilogue and full source', () => {
    const source = '# Master assets\n\n```text\nCHAR_RANIA_01\n```\n\n' + shot('S01') + '## Production notes\n\nKEYFRAME PENDING VISUAL CHECK\n';
    const parts = parseShotOutput(source);
    expect(parts.map(p => p.type === 'markdown' ? p.content : p.shot.raw).join('')).toBe(source);
    expect(parts[0].type).toBe('markdown'); expect(parts.at(-1)?.type).toBe('markdown');
    expect(shots(source)[0].video).not.toContain('Production notes');
  });
  test('does not interpret headings inside prompts as new shots', () => {
    expect(shots(shot('S01', '## S99 — not a real heading\n### OMNI FLASH\nStill image prompt'))).toHaveLength(1);
    expect(shots(shot('S01', '## S99 — not a real heading'))[0].image).toContain('S99');
  });
  test('supports Shot, Shoot, SHOT_S01 and same-level prompt headings', () => {
    for (const label of ['Shot 1', 'Shoot 1', 'SHOT_S01', '**S01**']) {
      expect(shots(shot(label).replaceAll('### NANO', '## NANO').replaceAll('### OMNI', '## OMNI'))[0].number).toBe(1);
    }
  });
  test('handles video-only revisions without inventing an image prompt', () => {
    const result = shots('## S03 — Revisi\n### OMNI FLASH — VIDEO PROMPT\n```text\nVIDEO ONLY\n```')[0];
    expect(result.image).toBe(''); expect(promptCopyText(result.video)).toBe('VIDEO ONLY');
  });
  test('shows an unheaded Omni response in the shot table, including stored replies', () => {
    const source = '## OMNI FLASH — VIDEO PROMPT\n\n```text\nSTORYBOARD_ID: STORYBOARD_EP01_C03_01\nVIDEO: 10 seconds\n```';
    const result = shots(source);
    expect(result).toHaveLength(1);
    expect(result[0].number).toBe(3);
    expect(result[0].image).toBe('');
    expect(promptCopyText(result[0].video)).toContain('VIDEO: 10 seconds');
    expect(parseShotOutput(source).map(part => part.type === 'shot' ? part.shot.raw : part.content).join('')).toBe(source);
    const html = renderToStaticMarkup(createElement(DirectorOutput, { content: source }));
    expect(html).toContain('<table class="shot-table">');
    expect(html).toContain('Buka Omni Flash Shot 3');
    expect(html).not.toContain('VIDEO: 10 seconds');
    expect(html).not.toContain('Frame awal Flow</th>');
  });
  test('gate-first Omni body opens as a video shot instead of raw Markdown', () => {
    const source = 'SHOT_WARDROBE_MASTER_ONLY_LOCK_V1:\nWARDROBE_SOURCE: @CHAR_SARI_01 master.\n\nOMNI_MASTER_REFERENCE_LOCK_V1:\nMASTER_AUTHORITY: @CHAR_SARI_01.\n\nOMNI_SPEAKER_TURN_LOCK_V1:\nAUDIO_EVENT_SOURCE: once.\n\nSTORYBOARD_ID: STORYBOARD_EP01_C02_01\nMODE: one 10s vertical video.\nEXACT_LINE: "Halo."';
    const result = shots(source);
    expect(result).toHaveLength(1);
    expect(result[0].number).toBe(2);
    expect(result[0].duration).toBe(10);
    expect(result[0].video).toBe(source);
    const html = renderToStaticMarkup(createElement(DirectorOutput, { content: source }));
    expect(html).toContain('<table class="shot-table">');
    expect(html).not.toContain('SHOT_WARDROBE_MASTER_ONLY_LOCK_V1');
  });
  test('pairs unheaded image and video prompts in one row', () => {
    const source = '### NANO BANANA PRO — 5-PANEL STORYBOARD REFERENCE\n```text\nSTORYBOARD_ID: STORYBOARD_EP01_C01_01\n```\n### OMNI FLASH — VIDEO PROMPT\n```text\nSTORYBOARD_ID: STORYBOARD_EP01_C01_01\n```';
    const result = shots(source);
    expect(result).toHaveLength(1);
    expect(result[0].image).toContain('STORYBOARD_ID: STORYBOARD_EP01_C01_01');
    expect(result[0].video).toContain('STORYBOARD_ID: STORYBOARD_EP01_C01_01');
  });
  test('separates consecutive unheaded video prompts by storyboard ID', () => {
    const source = '### OMNI FLASH — VIDEO PROMPT\n```text\nSTORYBOARD_ID: STORYBOARD_EP01_C01_01\n```\n### OMNI FLASH — VIDEO PROMPT\n```text\nSTORYBOARD_ID: STORYBOARD_EP01_C02_01\n```';
    expect(shots(source).map(item => item.number)).toEqual([1, 2]);
    expect(parseShotOutput(source).map(part => part.type === 'shot' ? part.shot.raw : part.content).join('')).toBe(source);
  });
  test('pairs storyboard reference and Omni T2V under a stable shot heading', () => {
    const source = shot('S01', 'STORYBOARD_ID: STORYBOARD_EP01_C01_01\nPanel 1–5', 'REFERENCES: @STORYBOARD_EP01_C01_01').replace('IMAGE KEYFRAME', '5-PANEL STORYBOARD REFERENCE');
    const result = shots(source);
    expect(result).toHaveLength(1);
    expect(result[0].image).toContain('Panel 1–5');
    expect(result[0].video).toContain('@STORYBOARD_EP01_C01_01');
    expect(parseShotOutput(source).map(part => part.type === 'shot' ? part.shot.raw : part.content).join('')).toBe(source);
  });
  test('keeps the manual Flow start frame separate from storyboard and video prompts', () => {
    const source = `## S01 — 00:00–00:10 | 10s | EP01_C01 — Penemuan
### NANO BANANA PRO — 5-PANEL STORYBOARD REFERENCE
===== COPY START: STORYBOARD_EP01_C01_01 =====
\`\`\`text
STORYBOARD_ID: STORYBOARD_EP01_C01_01
Five beats in one contact sheet.
\`\`\`
===== COPY END: STORYBOARD_EP01_C01_01 =====
### FLOW START FRAME — NANO BANANA PRO
===== COPY START: START_FRAME_EP01_C01_01 =====
\`\`\`text
START_FRAME_ID: START_FRAME_EP01_C01_01
One clean 9:16 photograph, no panels.
\`\`\`
===== COPY END: START_FRAME_EP01_C01_01 =====
### OMNI FLASH — VIDEO PROMPT
\`\`\`text
START_FRAME_SOURCE: START_FRAME_EP01_C01_01
One 10s continuous video.
\`\`\``;
    const result = shots(source)[0];
    expect(promptCopyText(result.image)).toContain('Five beats in one contact sheet.');
    expect(promptCopyText(result.startFrame)).toBe('START_FRAME_ID: START_FRAME_EP01_C01_01\nOne clean 9:16 photograph, no panels.');
    expect(promptCopyText(result.video)).toContain('START_FRAME_SOURCE: START_FRAME_EP01_C01_01');
    expect(result.image).not.toContain('START_FRAME_ID');
    expect(result.startFrame).not.toContain('STORYBOARD_ID');
    expect(result.video).not.toContain('One clean 9:16 photograph');
    const html = renderToStaticMarkup(createElement(DirectorOutput, { content: source }));
    expect(html).toContain('Buka frame awal Shot 1');
  });
  test('recognizes Flow copy blocks when Drado omits prompt subheadings', () => {
    const source = `## S01 — 00:00–00:10 | 10s | EP01_C01 — Penemuan
### Peta 5 panel · 10 detik
| Panel | Beat |
|---|---|
| 1 | Lina opens the box |
===== COPY START: STORYBOARD_EP01_C01_01 =====
\`\`\`text
STORYBOARD_ID: STORYBOARD_EP01_C01_01
PANEL 1: Lina opens the box.
\`\`\`
===== COPY END: STORYBOARD_EP01_C01_01 =====
===== COPY START: EP01_C01 OMNI 10S VIDEO =====
\`\`\`text
REFERENCES: @STORYBOARD_EP01_C01_01
MODE: one 10s video.
\`\`\`
===== COPY END: EP01_C01 OMNI 10S VIDEO =====

## S02 — 00:10–00:20 | 10s | EP01_C02 — Konfrontasi
===== COPY START: STORYBOARD_EP01_C02_01 =====
\`\`\`text
STORYBOARD_ID: STORYBOARD_EP01_C02_01
CONTINUITY SOURCE: previous storyboard S01 Panel 5 → current storyboard Panel 1
\`\`\`
===== COPY END: STORYBOARD_EP01_C02_01 =====
===== COPY START: EP01_C02 OMNI 10S VIDEO =====
\`\`\`text
REFERENCES: @STORYBOARD_EP01_C02_01
\`\`\`
===== COPY END: EP01_C02 OMNI 10S VIDEO =====`;
    const result = shots(source);
    expect(result).toHaveLength(2);
    expect(promptCopyText(result[0].image)).toContain('STORYBOARD_ID: STORYBOARD_EP01_C01_01');
    expect(promptCopyText(result[0].video)).toContain('MODE: one 10s video.');
    expect(promptCopyText(result[1].image)).toContain('CONTINUITY SOURCE: previous storyboard S01 Panel 5');
    expect(promptCopyText(result[1].video)).toBe('REFERENCES: @STORYBOARD_EP01_C02_01');
    expect(result[0].image).not.toContain('COPY END');
  });
  test('copies standalone storyboard continuity instructions for Flow', () => {
    const image = 'STORYBOARD_ID: STORYBOARD_EP01_C02_01\nPREVIOUS_STORYBOARD_ID: STORYBOARD_EP01_C01_01\nCONTINUITY SOURCE: previous storyboard S01 Panel 5 → current storyboard Panel 1\nINHERITED_PHYSICAL_STATE: Ibu sits left with paper in right hand; Rani stands right.\nCAMERA_PROJECTION_CHANGE: east-side medium; physical marks remain fixed.\nPANEL 1: inherit the same physical state.';
    const source = shot('S02', image).replace('IMAGE KEYFRAME', '5-PANEL STORYBOARD REFERENCE');
    const result = shots(source)[0];
    expect(promptCopyText(result.image)).toBe(image);
  });
  test('keeps casting replies as Markdown', () => {
    const source = '## CASTING\n1. AUTO\n2. CUSTOM\n3. CAMPURAN';
    expect(parseShotOutput(source)).toEqual([{ type: 'markdown', content: source }]);
  });
  test('copies full prompt bodies without fences, including nested shorter fences', () => {
    expect(promptCopyText('```text\nREFERENCES: @CHAR_RANIA_01\n\nFull prompt\n```')).toBe('REFERENCES: @CHAR_RANIA_01\n\nFull prompt');
    expect(promptCopyText('~~~~text\n```text\ninside\n```\n~~~~')).toBe('```text\ninside\n```');
    expect(promptCopyText('Plain full prompt')).toBe('Plain full prompt');
    const incomplete = '```text\nfirst\n```\n```text\nunfinished';
    expect(promptCopyText(incomplete)).toBe(incomplete);
  });
  test('renders each shot as a table row with prompt actions', () => {
    const html = renderToStaticMarkup(createElement(DirectorOutput, { content: shot('S01') + shot('S02') }));
    expect(html).toContain('<table class="shot-table">');
    expect(html.match(/class="shot-table-row"/g)).toHaveLength(2);
    expect(html).not.toContain('class="shot-card"');
    expect(html).toContain('Buka Nano Banana Pro Shot 1');
    expect(html).toContain('Buka Omni Flash Shot 2');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Buka prompt Shot 1'); expect(html).toContain('Buka prompt Shot 2');
    expect(html).not.toContain('IMAGE CONTENT'); expect(html).not.toContain('VIDEO CONTENT');
  });
  test('extracts character-attributed dialogue for the Dialog tab', () => {
    const dialogue = extractDialogue(`CAMERA: close-up; keep the framing "steady".\nDIALOGUE:\nCHAR_RANIA_01 (Rania): "Jangan pergi."\n- CHAR_BIMA_02 (Bima): “Aku harus pergi.”`);
    expect(dialogue).toHaveLength(2);
    expect(dialogue.map(line => line.text)).toEqual(['Jangan pergi.', 'Aku harus pergi.']);
    expect(dialogue.map(line => line.speaker)).toEqual(['Rania', 'Bima']);
    expect(dialogue.map(line => line.speakerId)).toEqual(['CHAR_RANIA_01', 'CHAR_BIMA_02']);
  });
  test('accepts Markdown-formatted explicit dialogue fields', () => {
    const dialogue = extractDialogue('LINE_1\nSPEAKER_ID: CHAR_RANIA_01\nSPEAKER_NAME: Rania\n**EXACT_LINE:** "Aku di sini."');
    expect(dialogue).toHaveLength(1);
    expect(dialogue[0]).toMatchObject({ text: 'Aku di sini.', speaker: 'Rania', speakerId: 'CHAR_RANIA_01' });
  });
  test('extracts Omni dialogue target maps', () => {
    const dialogue = extractDialogue(`DIALOGUE TARGET MAP:
S02_L01 0.3–1.2s Arya/VOICE_ARYA_01 → Bagas, [tegas lelah], "Besok ikut kerja." Arya mouth only.
S02_L02 2.1–3.0s Bagas/VOICE_BAGAS_01 → Arya, [manja defensif], "Aku masih sekolah." Bagas mouth only.`);
    expect(dialogue).toHaveLength(2);
    expect(dialogue.map(line => line.text)).toEqual(['Besok ikut kerja.', 'Aku masih sekolah.']);
    expect(dialogue.map(line => line.speaker)).toEqual(['Arya', 'Bagas']);
    expect(dialogue.map(line => line.emotion)).toEqual(['tegas lelah', 'manja defensif']);
  });
});
