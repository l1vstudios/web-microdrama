import { promptCopyText } from './shot-output';

export function minimaxSpeakingPair(prompt: string): { speaker: string; addressee: string } | undefined {
  const text = promptCopyText(prompt);
  const speaker = /\bSPEAKER(?:_ID)?\s*[:=]\s*@?(CHAR_[A-Z0-9_]+)/i.exec(text)?.[1];
  if (!speaker) return;
  const cast = [...new Set(text.match(/\bCHAR_[A-Z0-9_]+\b/g) || [])];
  const explicit = /\bADDRESSEE(?:_ID)?\s*[:=]\s*@?(CHAR_[A-Z0-9_]+)/i.exec(text)?.[1];
  const addressee = explicit && cast.includes(explicit) ? explicit : cast.length === 2 ? cast.find(id => id !== speaker) : undefined;
  return addressee && addressee !== speaker ? { speaker, addressee } : undefined;
}

export function minimaxCharacterName(id: string): string {
  return id.replace(/^CHAR_/, '').replace(/_\d+$/, '').split('_').map(word => word[0] + word.slice(1).toLowerCase()).join(' ');
}
