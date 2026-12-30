import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  AIProviderSettings,
  CameraMotion,
  DramaProject,
  Episode,
  ShotItem,
  StudioView,
} from '../types';
import { buildApiConfig, postJson } from '../lib/api';
import {
  buildScriptDigestFromProject,
  mergeExtractedBible,
  type ExtractedBiblePayload,
} from '../lib/bibleExtractor';
import { MediaThumb } from './MediaThumb';

interface ScriptStoryboardViewProps {
  project: DramaProject;
  activeEpisodeId: string;
  settings: AIProviderSettings;
  onSelectEpisode: (id: string) => void;
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
  onCreateSnapshotBeforeChange: (label: string, note: string) => void;
  onNavigate?: (view: StudioView) => void;
}

const CAMERA_MOTIONS: Array<{ value: CameraMotion; label: string }> = [
  { value: 'zoom-in', label: '緩慢推進' },
  { value: 'zoom-out', label: '緩慢拉遠' },
  { value: 'pan-left', label: '向左橫移' },
  { value: 'pan-right', label: '向右橫移' },
  { value: 'static', label: '定格凝視' },
];

export function ScriptStoryboardView({
  project,
  activeEpisodeId,
  settings,
  onSelectEpisode,
  onUpdateProject,
  onCreateSnapshotBeforeChange,
  onNavigate,
}: ScriptStoryboardViewProps) {
  const [viewMode, setViewMode] = useState<'grid' | 'table' | 'script'>('grid');
  const [shotCount, setShotCount] = useState(8);
  const [generating, setGenerating] = useState(false);
  const [extractingBible, setExtractingBible] = useState(false);
  const [bibleReadyBanner, setBibleReadyBanner] = useState(false);
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [rewriteNotes, setRewriteNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleExtractBible = async () => {
    const scriptText = buildScriptDigestFromProject(project);
    if (!scriptText) {
      setError('目前尚無可供分析的劇本或分鏡內容，請先輸入大綱、劇本或生成分鏡。');
      return;
    }
    setExtractingBible(true);
    setError('');
    setNotice('');
    setBibleReadyBanner(false);
    try {
      const res = await postJson<{
        ok: boolean;
        data: ExtractedBiblePayload;
      }>('/api/ai/extract-bible', {
        projectTitle: project.title,
        logline: project.logline,
        visualStyle: project.visualStyle,
        worldBackground: project.worldBackground,
        scriptText,
        existingCharacters: project.characters.map((c) => c.name),
        existingLocations: project.locations.map((l) => l.name),
        existingProps: project.props.map((p) => p.name),
        config: buildApiConfig(settings),
      });

      let counts = { addedChars: 0, addedLocs: 0, addedProps: 0, updatedCount: 0 };
      onUpdateProject((prev) => {
        const merged = mergeExtractedBible(prev, res.data || {});
        counts = {
          addedChars: merged.addedChars,
          addedLocs: merged.addedLocs,
          addedProps: merged.addedProps,
          updatedCount: merged.updatedCount,
        };
        return merged.nextProject;
      });

      setBibleReadyBanner(true);
      setNotice(
        `已從劇本生成並同步至「角色場地道具」：新增 ${counts.addedChars} 位角色、${counts.addedLocs} 個場地、${counts.addedProps} 件道具${
          counts.updatedCount > 0 ? `（並補齊 ${counts.updatedCount} 項既有欄位）` : ''
        }。`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成角色場地道具失敗');
    } finally {
      setExtractingBible(false);
    }
  };

  const episode: Episode | undefined =
    project.episodes.find((ep) => ep.id === activeEpisodeId) || project.episodes[0];

  if (!episode) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-8 text-sm text-slate-600 dark:text-slate-400">
        目前尚無分集，請先新增一集。
      </div>
    );
  }

  const updateEpisode = (updater: (ep: Episode) => Episode) => {
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      episodes: prev.episodes.map((ep) =>
        ep.id === episode.id ? { ...updater(ep), updatedAt: new Date().toISOString() } : ep
      ),
    }));
  };

  const handleAddEpisode = () => {
    const nextNum =
      project.episodes.reduce((max, ep) => Math.max(max, ep.episodeNumber), 0) + 1;
    const newEp: Episode = {
      id: `ep_${Date.now()}`,
      episodeNumber: nextNum,
      title: `第 ${nextNum} 集新篇章`,
      summary: '在此輸入本集核心衝突與轉折…',
      hook: '在此輸入結尾懸念鉤子…',
      scriptMarkdown: '',
      shots: [],
      targetDurationSec: project.episodeDurationSec || 60,
      updatedAt: new Date().toISOString(),
    };
    onUpdateProject((prev) => ({
      ...prev,
      episodes: [...prev.episodes, newEp],
      updatedAt: new Date().toISOString(),
    }));
    onSelectEpisode(newEp.id);
  };

  const handleGenerateEpisode = async () => {
    setGenerating(true);
    setError('');
    setNotice('');
    try {
      if (episode.shots.length > 0 || episode.scriptMarkdown.trim().length > 20) {
        onCreateSnapshotBeforeChange(
          `EP${episode.episodeNumber} 重生前備份`,
          `AI 重新生成第 ${episode.episodeNumber} 集前自動建立快照`
        );
      }

      const res = await postJson<{
        ok: boolean;
        data: {
          scriptMarkdown: string;
          shots: Array<{
            sceneHeading: string;
            durationSec: number;
            framing: string;
            cameraMotion: CameraMotion;
            cameraNote: string;
            action: string;
            dialogue: string;
            speaker: string;
            voiceStyle: string;
            audioNote: string;
            characterNames: string[];
            locationName: string;
            propNames: string[];
            visualPrompt: string;
            negativePrompt: string;
          }>;
        };
      }>('/api/ai/generate-episode', {
        projectTitle: project.title,
        logline: project.logline,
        visualStyle: project.visualStyle,
        worldBackground: project.worldBackground,
        aspectRatio: project.aspectRatio,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.title,
        episodeSummary: episode.summary,
        episodeHook: episode.hook,
        targetDurationSec: episode.targetDurationSec,
        characters: project.characters,
        locations: project.locations,
        props: project.props,
        shotCount,
        config: buildApiConfig(settings),
      });

      const generatedShots: ShotItem[] = (res.data.shots || []).map((s, idx) => {
        const matchedLoc = project.locations.find((l) =>
          s.locationName && l.name.includes(s.locationName)
        );
        const matchedChar = project.characters.find((c) =>
          (s.characterNames || []).some((cn) => c.name.includes(cn) || cn.includes(c.name))
        );
        return {
          id: `shot_${Date.now()}_${idx}`,
          order: idx + 1,
          sceneHeading: s.sceneHeading || `場次 ${idx + 1}`,
          durationSec: Math.max(2, Number(s.durationSec) || 5),
          framing: s.framing || '中景',
          cameraMotion: ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'static'].includes(
            s.cameraMotion
          )
            ? s.cameraMotion
            : 'zoom-in',
          cameraNote: s.cameraNote || '',
          action: s.action || '',
          dialogue: s.dialogue || '',
          speaker: s.speaker || '',
          voiceStyle: s.voiceStyle || '',
          audioNote: s.audioNote || '',
          characterNames: s.characterNames || [],
          locationName: s.locationName || '',
          propNames: s.propNames || [],
          visualPrompt: s.visualPrompt || '',
          negativePrompt: s.negativePrompt || 'lowres, blurry, watermark, text',
          imageUrl: matchedChar?.referenceImageUrl || matchedLoc?.referenceImageUrl,
          status: 'ready',
        };
      });

      updateEpisode((ep) => ({
        ...ep,
        scriptMarkdown: res.data.scriptMarkdown || ep.scriptMarkdown,
        shots: generatedShots,
      }));
      setNotice(`已生成第 ${episode.episodeNumber} 集完整劇本與 ${generatedShots.length} 個分鏡，並自動配對既有參考圖。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失敗，請重試');
    } finally {
      setGenerating(false);
    }
  };

  const handleRewriteShot = async (shot: ShotItem) => {
    const instruction =
      (rewriteNotes[shot.id] || '').trim() || '強化戲劇張力與電影感構圖，讓台詞更自然凝練';
    setRewritingId(shot.id);
    setError('');
    try {
      const res = await postJson<{ ok: boolean; data: Partial<ShotItem> }>('/api/ai/rewrite-shot', {
        shot,
        instruction,
        visualStyle: project.visualStyle,
        config: buildApiConfig(settings),
      });
      updateEpisode((ep) => ({
        ...ep,
        shots: ep.shots.map((s) => (s.id === shot.id ? { ...s, ...res.data, id: s.id, order: s.order } : s)),
      }));
      setRewriteNotes((prev) => ({ ...prev, [shot.id]: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : '重寫分鏡失敗');
    } finally {
      setRewritingId(null);
    }
  };

  const handleAddShot = () => {
    const newShot: ShotItem = {
      id: `shot_${Date.now()}`,
      order: episode.shots.length + 1,
      sceneHeading: '內景・新場次・夜',
      durationSec: 5,
      framing: '中景',
      cameraMotion: 'zoom-in',
      cameraNote: '',
      action: '',
      dialogue: '',
      speaker: project.characters[0]?.name || '',
      voiceStyle: '',
      audioNote: '',
      characterNames: [],
      locationName: project.locations[0]?.name || '',
      propNames: [],
      visualPrompt: '',
      negativePrompt: 'lowres, blurry, watermark, text',
      status: 'draft',
    };
    updateEpisode((ep) => ({ ...ep, shots: [...ep.shots, newShot] }));
  };

  const moveShot = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= episode.shots.length) return;
    updateEpisode((ep) => {
      const next = [...ep.shots];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...ep, shots: next.map((s, i) => ({ ...s, order: i + 1 })) };
    });
  };

  const updateShot = (shotId: string, patch: Partial<ShotItem>) => {
    updateEpisode((ep) => ({
      ...ep,
      shots: ep.shots.map((s) => (s.id === shotId ? { ...s, ...patch } : s)),
    }));
  };

  const deleteShot = (shotId: string) => {
    updateEpisode((ep) => ({
      ...ep,
      shots: ep.shots
        .filter((s) => s.id !== shotId)
        .map((s, idx) => ({ ...s, order: idx + 1 })),
    }));
  };

  const totalDur = episode.shots.reduce((acc, s) => acc + (Number(s.durationSec) || 0), 0);

  return (
    <div className="space-y-6">
      {/* Episode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {project.episodes.map((ep) => (
            <button
              key={ep.id}
              type="button"
              onClick={() => onSelectEpisode(ep.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                ep.id === episode.id
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              EP {String(ep.episodeNumber).padStart(2, '0')} · {ep.title}
            </button>
          ))}
          <button
            type="button"
            onClick={handleAddEpisode}
            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 transition-colors hover:border-[#E5A93B]/60 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新增集數</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExtractBible}
            disabled={extractingBible || generating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/60 bg-[#E5A93B]/14 px-3.5 py-2 text-xs font-medium text-[#784F00] transition-colors hover:bg-[#E5A93B]/25 disabled:opacity-50 dark:text-[#FCE7B2] whitespace-nowrap shrink-0"
          >
            {extractingBible ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{extractingBible ? '提取設定中…' : '生成角色場地道具'}</span>
          </button>
          <select
            value={shotCount}
            onChange={(e) => setShotCount(Number(e.target.value))}
            className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-2 font-mono text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
          >
            {[4, 6, 8, 10, 12].map((n) => (
              <option key={n} value={n}>
                {n} 個分鏡
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleGenerateEpisode}
            disabled={generating || extractingBible}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            <span>{generating ? '生成中…' : 'AI 生成劇本與分鏡'}</span>
          </button>
        </div>
      </div>

      {/* Episode Metadata & Mode Switch */}
      <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">本集標題</label>
            <input
              value={episode.title}
              onChange={(e) => updateEpisode((ep) => ({ ...ep, title: e.target.value }))}
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">核心衝突大綱</label>
            <input
              value={episode.summary}
              onChange={(e) => updateEpisode((ep) => ({ ...ep, summary: e.target.value }))}
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">結尾懸念鉤子</label>
            <input
              value={episode.hook}
              onChange={(e) => updateEpisode((ep) => ({ ...ep, hook: e.target.value }))}
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-white/6 pt-4">
          <div className="flex items-center gap-1 rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
            {[
              { id: 'grid', label: '分鏡卡片', Icon: LayoutGrid },
              { id: 'table', label: '分鏡表', Icon: List },
              { id: 'script', label: '完整劇本', Icon: Wand2 },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id as 'grid' | 'table' | 'script')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === id
                    ? 'bg-slate-200/80 dark:bg-[#1D232E] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span>{episode.shots.length} 鏡</span>
            <span aria-hidden="true">·</span>
            <span>預估總長 {totalDur} 秒</span>
            <span aria-hidden="true">·</span>
            {onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('bible')}
                className="text-slate-700 underline-offset-2 hover:text-[#9A6700] hover:underline dark:text-slate-300 dark:hover:text-[#E5A93B] whitespace-nowrap"
              >
                角色 {project.characters.length} · 場地 {project.locations.length} · 道具 {project.props.length}
              </button>
            ) : (
              <span>
                角色 {project.characters.length} · 場地 {project.locations.length} · 道具 {project.props.length}
              </span>
            )}
            <button
              type="button"
              onClick={handleAddShot}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新增鏡頭</span>
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5A93B]/30 bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10 px-4 py-2.5 text-xs text-[#784F00] dark:text-[#FDECC4]">
          <span>{notice}</span>
          {bibleReadyBanner && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('bible')}
              className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline whitespace-nowrap shrink-0"
            >
              <span>前往角色場地道具</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Script Editor */}
      {viewMode === 'script' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">分集場次劇本（Markdown）</h3>
            <span className="text-xs text-slate-500">可自由修訂並隨版本快照儲存</span>
          </div>
          <textarea
            rows={20}
            value={episode.scriptMarkdown}
            onChange={(e) => updateEpisode((ep) => ({ ...ep, scriptMarkdown: e.target.value }))}
            placeholder="點擊上方「AI 生成劇本與分鏡」，或直接撰寫場次劇本…"
            className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-4 font-sans text-sm leading-7 text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
          />
        </div>
      )}

      {/* Storyboard Grid */}
      {viewMode === 'grid' && (
        <>
          {episode.shots.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] py-16 text-center">
              <p className="text-sm text-slate-700 dark:text-slate-300">本集尚未建立分鏡</p>
              <p className="text-xs text-slate-500">
                點擊右上角「AI 生成劇本與分鏡」，系統會依角色、場地與風格一次產出完整鏡頭與英文 Prompt。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              {episode.shots.map((shot, idx) => (
                <article
                  key={shot.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]"
                >
                  <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/6 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2.5 text-xs">
                      <span className="font-mono font-semibold text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                        #{String(shot.order).padStart(2, '0')}
                      </span>
                      <span className="truncate text-slate-800 dark:text-slate-200">{shot.sceneHeading}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="shrink-0 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {shot.durationSec}s
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveShot(idx, -1)}
                        disabled={idx === 0}
                        className="rounded p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                        title="上移"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveShot(idx, 1)}
                        disabled={idx === episode.shots.length - 1}
                        className="rounded p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30"
                        title="下移"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteShot(shot.id)}
                        className="rounded p-1 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                        title="刪除鏡頭"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-12">
                    <div className="space-y-2 sm:col-span-5">
                      <MediaThumb
                        src={shot.imageUrl}
                        alt={`鏡頭 ${shot.order}`}
                        kind="shot"
                        label={shot.framing}
                        className="aspect-[16/10] w-full rounded-lg border border-slate-200/80 dark:border-white/6"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={shot.framing}
                          onChange={(e) => updateShot(shot.id, { framing: e.target.value })}
                          placeholder="景別"
                          className="rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        />
                        <select
                          value={shot.cameraMotion}
                          onChange={(e) =>
                            updateShot(shot.id, { cameraMotion: e.target.value as CameraMotion })
                          }
                          className="rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        >
                          {CAMERA_MOTIONS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-500">秒數</span>
                        <input
                          type="number"
                          min={2}
                          max={20}
                          value={shot.durationSec}
                          onChange={(e) =>
                            updateShot(shot.id, {
                              durationSec: Math.max(2, Math.min(20, Number(e.target.value) || 5)),
                            })
                          }
                          className="w-16 rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2 py-1 font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums focus:border-[#E5A93B] focus:outline-none"
                        />
                        <input
                          value={shot.speaker}
                          onChange={(e) => updateShot(shot.id, { speaker: e.target.value })}
                          placeholder="說話者"
                          className="flex-1 rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2 py-1 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5 sm:col-span-7">
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">畫面動作</label>
                        <textarea
                          rows={2}
                          value={shot.action}
                          onChange={(e) => updateShot(shot.id, { action: e.target.value })}
                          className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">
                          對白台詞（{shot.voiceStyle || '自然語氣'}）
                        </label>
                        <textarea
                          rows={2}
                          value={shot.dialogue}
                          onChange={(e) => updateShot(shot.id, { dialogue: e.target.value })}
                          placeholder="無台詞留空"
                          className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs leading-relaxed text-[#784F00] dark:text-[#FDECC4] placeholder:text-slate-600 focus:border-[#E5A93B] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-slate-500">
                          英文視覺 Prompt（ComfyUI 生圖）
                        </label>
                        <textarea
                          rows={2}
                          value={shot.visualPrompt}
                          onChange={(e) => updateShot(shot.id, { visualPrompt: e.target.value })}
                          className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 focus:border-[#E5A93B] focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <input
                          value={rewriteNotes[shot.id] || ''}
                          onChange={(e) =>
                            setRewriteNotes((prev) => ({ ...prev, [shot.id]: e.target.value }))
                          }
                          placeholder="選填：輸入重寫指示（例如更壓迫、特寫手部）"
                          className="flex-1 rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 placeholder:text-slate-600 focus:border-[#E5A93B] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={rewritingId === shot.id}
                          onClick={() => handleRewriteShot(shot)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 dark:border-white/12 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 transition-colors hover:border-[#E5A93B]/50 hover:text-[#9A6700] dark:hover:text-[#E5A93B] disabled:opacity-50 whitespace-nowrap"
                        >
                          {rewritingId === shot.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          <span>AI 重寫</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* Compact Storyboard Table */}
      {viewMode === 'table' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/8 text-slate-600 dark:text-slate-400">
                <th className="px-4 py-3 font-medium">鏡號</th>
                <th className="px-4 py-3 font-medium">場次</th>
                <th className="px-4 py-3 font-medium">景別／運鏡</th>
                <th className="px-4 py-3 font-medium">秒數</th>
                <th className="px-4 py-3 font-medium">說話者</th>
                <th className="px-4 py-3 font-medium">台詞與動作</th>
                <th className="px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/6 text-slate-800 dark:text-slate-200">
              {episode.shots.map((shot) => (
                <tr key={shot.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                    {String(shot.order).padStart(2, '0')}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{shot.sceneHeading}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                    {shot.framing} · {CAMERA_MOTIONS.find((m) => m.value === shot.cameraMotion)?.label}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums">{shot.durationSec}s</td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{shot.speaker || '—'}</td>
                  <td className="max-w-sm px-4 py-3">
                    <div className="line-clamp-1 text-[#784F00] dark:text-[#FDECC4]">{shot.dialogue || '（無對白）'}</div>
                    <div className="line-clamp-1 text-slate-500">{shot.action}</div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleRewriteShot(shot)}
                      className="text-xs text-slate-600 dark:text-slate-400 hover:text-[#9A6700] dark:hover:text-[#E5A93B]"
                    >
                      {rewritingId === shot.id ? '重寫中…' : 'AI 潤飾'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
