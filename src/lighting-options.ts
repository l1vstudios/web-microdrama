import type { Lighting } from './drado-api';
export const lightingOptions: { id: Lighting; label: string; description: string }[] = [
  { id: 'auto', label: 'Auto (Default)', description: 'Pencahayaan alami dan fleksibel, mengikuti suasana adegan cerita.' },
  { id: 'drama', label: 'Drama · Natural Soft', description: 'Pencahayaan sinematik lembut dengan bayangan natural untuk drama emosional.' },
  { id: 'outdoor', label: 'Outdoor · Sunny Realism', description: 'Cahaya matahari luar ruangan yang hangat dan realistis.' },
  { id: 'horror', label: 'Horror · Low-Key Chiaroscuro', description: 'Kontras gelap tinggi untuk horor; skill Hitchcock Suspense aktif otomatis untuk mengatur ancaman dan waktu scare.' },
  { id: 'fantasy', label: 'Fantasy · Cinematic Illustration', description: 'Karakter, kostum, dunia, dan cahaya bergaya ilustrasi fantasy sinematik yang konsisten.' },
  { id: 'anime', label: 'Anime · 2D Cinematic', description: 'Karakter anime 2D, line art bersih, cel shading, dan animasi yang konsisten.' },
];
