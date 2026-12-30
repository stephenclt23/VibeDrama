import type {
  CharacterProfile,
  DramaProject,
  LocationProfile,
  PropProfile,
  VoiceName,
} from '../types';

export interface ExtractedBiblePayload {
  characters?: Array<Partial<CharacterProfile>>;
  locations?: Array<Partial<LocationProfile>>;
  props?: Array<Partial<PropProfile>>;
}

const VALID_VOICES = new Set<VoiceName>(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

export function buildScriptDigestFromProject(project: DramaProject): string {
  const sections: string[] = [];
  for (const ep of project.episodes) {
    const lines: string[] = [`【第 ${ep.episodeNumber} 集：${ep.title}】`];
    if (ep.summary?.trim()) lines.push(`大綱：${ep.summary.trim()}`);
    if (ep.hook?.trim()) lines.push(`鉤子：${ep.hook.trim()}`);
    if (ep.scriptMarkdown?.trim()) lines.push(`劇本：\n${ep.scriptMarkdown.trim()}`);
    if (ep.shots.length > 0) {
      lines.push('分鏡：');
      for (const s of ep.shots) {
        const refs = [
          s.characterNames?.length ? `角色:${s.characterNames.join('/')}` : '',
          s.locationName ? `場地:${s.locationName}` : '',
          s.propNames?.length ? `道具:${s.propNames.join('/')}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        lines.push(
          `- [鏡${s.order}${s.sceneHeading ? ` ${s.sceneHeading}` : ''}] 動作：${s.action || '無'}${
            s.speaker || s.dialogue ? `；${s.speaker || '角色'}：「${s.dialogue || ''}」` : ''
          }${refs ? `（${refs}）` : ''}`
        );
      }
    }
    if (lines.length > 1) sections.push(lines.join('\n'));
  }
  return sections.join('\n\n').trim();
}

export function mergeExtractedBible(
  prev: DramaProject,
  payload: ExtractedBiblePayload
): {
  nextProject: DramaProject;
  addedChars: number;
  addedLocs: number;
  addedProps: number;
  updatedCount: number;
} {
  const norm = (s?: string) => (s || '').trim().toLowerCase();
  const stamp = Date.now();
  let addedChars = 0;
  let addedLocs = 0;
  let addedProps = 0;
  let updatedCount = 0;

  const nextChars = [...prev.characters];
  const charIdx = new Map(nextChars.map((c, i) => [norm(c.name), i]));
  for (const [i, raw] of (payload.characters || []).entries()) {
    const name = (raw.name || '').trim();
    if (!name) continue;
    const voiceCandidate = String(raw.suggestedVoice || '').trim() as VoiceName;
    const safeVoice: VoiceName = VALID_VOICES.has(voiceCandidate) ? voiceCandidate : 'Kore';
    const existingI = charIdx.get(norm(name));
    if (existingI !== undefined) {
      const cur = nextChars[existingI];
      nextChars[existingI] = {
        ...cur,
        role: cur.role || raw.role || '',
        age: cur.age || raw.age || '',
        appearance: cur.appearance || raw.appearance || '',
        outfit: cur.outfit || raw.outfit || '',
        personality: cur.personality || raw.personality || '',
        voicePersona: cur.voicePersona || raw.voicePersona || '',
        visualPrompt: cur.visualPrompt || raw.visualPrompt || '',
        negativePrompt:
          cur.negativePrompt || raw.negativePrompt || 'lowres, blurry, watermark, text',
      };
      updatedCount += 1;
    } else {
      nextChars.push({
        id: `char_${stamp}_${i}`,
        name,
        role: raw.role || '主要角色',
        age: raw.age || '',
        appearance: raw.appearance || '',
        outfit: raw.outfit || '',
        personality: raw.personality || '',
        voicePersona: raw.voicePersona || '',
        suggestedVoice: safeVoice,
        visualPrompt: raw.visualPrompt || '',
        negativePrompt: raw.negativePrompt || 'lowres, blurry, watermark, text',
      });
      charIdx.set(norm(name), nextChars.length - 1);
      addedChars += 1;
    }
  }

  const nextLocs = [...prev.locations];
  const locIdx = new Map(nextLocs.map((l, i) => [norm(l.name), i]));
  for (const [i, raw] of (payload.locations || []).entries()) {
    const name = (raw.name || '').trim();
    if (!name) continue;
    const existingI = locIdx.get(norm(name));
    if (existingI !== undefined) {
      const cur = nextLocs[existingI];
      nextLocs[existingI] = {
        ...cur,
        timeOfDay: cur.timeOfDay || raw.timeOfDay || '',
        mood: cur.mood || raw.mood || '',
        description: cur.description || raw.description || '',
        visualPrompt: cur.visualPrompt || raw.visualPrompt || '',
        negativePrompt:
          cur.negativePrompt || raw.negativePrompt || 'lowres, blurry, watermark, text',
      };
      updatedCount += 1;
    } else {
      nextLocs.push({
        id: `loc_${stamp}_${i}`,
        name,
        timeOfDay: raw.timeOfDay || '',
        mood: raw.mood || '',
        description: raw.description || '',
        visualPrompt: raw.visualPrompt || '',
        negativePrompt: raw.negativePrompt || 'lowres, blurry, watermark, text',
      });
      locIdx.set(norm(name), nextLocs.length - 1);
      addedLocs += 1;
    }
  }

  const nextProps = [...prev.props];
  const propIdx = new Map(nextProps.map((p, i) => [norm(p.name), i]));
  for (const [i, raw] of (payload.props || []).entries()) {
    const name = (raw.name || '').trim();
    if (!name) continue;
    const existingI = propIdx.get(norm(name));
    if (existingI !== undefined) {
      const cur = nextProps[existingI];
      nextProps[existingI] = {
        ...cur,
        material: cur.material || raw.material || '',
        significance: cur.significance || raw.significance || '',
        visualPrompt: cur.visualPrompt || raw.visualPrompt || '',
        negativePrompt:
          cur.negativePrompt || raw.negativePrompt || 'lowres, blurry, watermark, text',
      };
      updatedCount += 1;
    } else {
      nextProps.push({
        id: `prop_${stamp}_${i}`,
        name,
        material: raw.material || '',
        significance: raw.significance || '',
        visualPrompt: raw.visualPrompt || '',
        negativePrompt: raw.negativePrompt || 'lowres, blurry, watermark, text',
      });
      propIdx.set(norm(name), nextProps.length - 1);
      addedProps += 1;
    }
  }

  return {
    nextProject: {
      ...prev,
      updatedAt: new Date().toISOString(),
      characters: nextChars,
      locations: nextLocs,
      props: nextProps,
    },
    addedChars,
    addedLocs,
    addedProps,
    updatedCount,
  };
}
