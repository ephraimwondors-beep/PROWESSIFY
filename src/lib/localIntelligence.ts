import type {
  DesktopLocalInferenceProbe,
  OfflineCurriculumPack,
} from '../types/prowessify';

const OFFLINE_PACK_STORAGE_PREFIX = 'prowessify:intelligence:offline_pack:';

export function cacheOfflineIntelligencePack(
  studentId: string,
  pack: OfflineCurriculumPack
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      `${OFFLINE_PACK_STORAGE_PREFIX}${studentId}`,
      JSON.stringify(pack)
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadOfflineIntelligencePack(
  studentId: string
): OfflineCurriculumPack | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_PACK_STORAGE_PREFIX}${studentId}`);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineCurriculumPack;
  } catch {
    return null;
  }
}

export function searchOfflineCurriculumSnippets(
  pack: OfflineCurriculumPack,
  query: string
): Array<{
  documentId: string;
  curriculum: string;
  subject: string;
  topicKey: string;
  title: string;
  content: string;
  score: number;
}> {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  if (terms.length === 0) {
    return pack.kbSnippets.slice(0, 4).map((s) => ({ ...s, score: 1 }));
  }

  return pack.kbSnippets
    .map((snippet) => {
      const hay = `${snippet.title} ${snippet.subject} ${snippet.topicKey} ${snippet.content}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) score += 1;
        if (snippet.title.toLowerCase().includes(term)) score += 1.5;
      }
      return { ...snippet, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

export async function probeDesktopLocalInference(): Promise<DesktopLocalInferenceProbe | null> {
  if (typeof window === 'undefined') return null;
  if (!window.prowessifyDesktop?.probeLocalInference) return null;
  try {
    return await window.prowessifyDesktop.probeLocalInference();
  } catch {
    return null;
  }
}
