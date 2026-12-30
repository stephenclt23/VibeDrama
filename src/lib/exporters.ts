import type { DramaProject, Episode, LanguageCode } from '../types';

export function formatSrtTime(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatVttTime(totalSeconds: number): string {
  return formatSrtTime(totalSeconds).replace(',', '.');
}

export function formatShortTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function generateSrt(episode: Episode, lang: LanguageCode, primaryLang: LanguageCode): string {
  let cursor = 0;
  const blocks: string[] = [];
  let idx = 1;
  for (const shot of episode.shots) {
    const text =
      lang === primaryLang
        ? shot.dialogue
        : shot.translations?.[lang]?.text || shot.dialogue;
    const dur = Math.max(1, Number(shot.durationSec) || 5);
    if (text && text.trim()) {
      blocks.push(
        `${idx}\n${formatSrtTime(cursor + 0.15)} --> ${formatSrtTime(cursor + dur - 0.15)}\n${text.trim()}`
      );
      idx += 1;
    }
    cursor += dur;
  }
  return blocks.join('\n\n') + '\n';
}

export function generateVtt(episode: Episode, lang: LanguageCode, primaryLang: LanguageCode): string {
  let cursor = 0;
  const blocks: string[] = ['WEBVTT\n'];
  for (const shot of episode.shots) {
    const text =
      lang === primaryLang
        ? shot.dialogue
        : shot.translations?.[lang]?.text || shot.dialogue;
    const dur = Math.max(1, Number(shot.durationSec) || 5);
    if (text && text.trim()) {
      blocks.push(
        `${formatVttTime(cursor + 0.15)} --> ${formatVttTime(cursor + dur - 0.15)}\n${text.trim()}`
      );
    }
    cursor += dur;
  }
  return blocks.join('\n\n') + '\n';
}

export function generateProjectMarkdown(project: DramaProject): string {
  const lines: string[] = [
    `# ${project.title}`,
    '',
    `> ${project.logline}`,
    '',
    `- **視覺風格**：${project.visualStyle}`,
    `- **時代背景**：${project.worldBackground}`,
    `- **畫面比例**：${project.aspectRatio}`,
    `- **總集數**：${project.episodeCount} 集`,
    `- **調性**：${project.tone}`,
    '',
    '## 故事總綱',
    project.synopsis,
    '',
    '## 角色設定',
    ...project.characters.flatMap((c) => [
      `### ${c.name}（${c.role}）`,
      `- 年齡：${c.age}｜建議配音：${c.suggestedVoice}`,
      `- 外型：${c.appearance}`,
      `- 服裝：${c.outfit}`,
      `- 性格：${c.personality}`,
      `- Visual Prompt: \`${c.visualPrompt}\``,
      '',
    ]),
    '## 場地設定',
    ...project.locations.flatMap((l) => [
      `### ${l.name}（${l.timeOfDay}）`,
      `- 氛圍：${l.mood}`,
      `- 描述：${l.description}`,
      `- Visual Prompt: \`${l.visualPrompt}\``,
      '',
    ]),
    '## 道具設定',
    ...project.props.flatMap((p) => [
      `### ${p.name}`,
      `- 劇情意義：${p.significance}`,
      `- 材質：${p.material}`,
      `- Visual Prompt: \`${p.visualPrompt}\``,
      '',
    ]),
    '## 分集劇本與分鏡',
    ...project.episodes.flatMap((ep) => [
      `### 第 ${ep.episodeNumber} 集：${ep.title}`,
      ep.summary,
      `**結尾鉤子**：${ep.hook}`,
      '',
      ep.scriptMarkdown || '',
      '',
      '| # | 景別 | 運鏡 | 秒數 | 動作 | 台詞 | Visual Prompt |',
      '|---|------|------|------|------|------|---------------|',
      ...ep.shots.map(
        (s) =>
          `| ${s.order} | ${s.framing} | ${s.cameraMotion} | ${s.durationSec}s | ${s.action.replace(/\|/g, '／')} | ${s.dialogue.replace(/\|/g, '／')} | ${s.visualPrompt.replace(/\|/g, ' ')} |`
      ),
      '',
    ]),
  ];
  return lines.join('\n');
}

export function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
