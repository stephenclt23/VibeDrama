import { useRef, useState } from 'react';
import {
  Download,
  Film,
  Languages,
  Loader2,
  Mic,
  Play,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  VOICE_OPTIONS,
  type AIProviderSettings,
  type ComfyWorkflowDefinition,
  type DramaProject,
  type Episode,
  type LanguageCode,
  type MediaAsset,
  type VoiceName,
} from '../types';
import {
  buildApiConfig,
  buildPatchedComfyWorkflow,
  generateTtsForText,
  postJson,
} from '../lib/api';
import {
  formatShortTime,
  formatSrtTime,
  generateSrt,
  generateVtt,
  triggerDataUrlDownload,
  triggerDownload,
} from '../lib/exporters';
import { composeEpisodeVideo } from '../lib/videoComposer';
import { MediaThumb } from './MediaThumb';

/* ---------- Video Composer View (#7) ---------- */
interface VideoStudioViewProps {
  project: DramaProject;
  activeEpisodeId: string;
  settings: AIProviderSettings;
  workflows: ComfyWorkflowDefinition[];
  assets: MediaAsset[];
  onSelectEpisode: (id: string) => void;
  onAddAsset: (asset: MediaAsset) => Promise<void>;
}

export function VideoStudioView({
  project,
  activeEpisodeId,
  settings,
  workflows,
  assets,
  onSelectEpisode,
  onAddAsset,
}: VideoStudioViewProps) {
  const episode: Episode | undefined =
    project.episodes.find((ep) => ep.id === activeEpisodeId) || project.episodes[0];
  const [subtitleLang, setSubtitleLang] = useState<LanguageCode>(project.primaryLanguage);
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [colorGrade, setColorGrade] = useState<'noir' | 'warm' | 'cool' | 'clean'>('noir');
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoMime, setVideoMime] = useState('video/webm');
  const [videoDuration, setVideoDuration] = useState(0);
  const [comfyNotice, setComfyNotice] = useState('');
  const [error, setError] = useState('');

  if (!episode) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-8 text-sm text-slate-600 dark:text-slate-400">
        尚未建立任何集數。
      </div>
    );
  }

  const totalDur = episode.shots.reduce((acc, s) => acc + (Number(s.durationSec) || 0), 0);
  const audioCount = episode.shots.filter((s) => s.audioByLang?.[subtitleLang]).length;

  const handleCompose = async () => {
    setRendering(true);
    setError('');
    setComfyNotice('');
    setProgress(2);
    setProgressLabel('準備合成環境…');
    try {
      const result = await composeEpisodeVideo({
        episode,
        aspectRatio: project.aspectRatio,
        subtitleLang,
        primaryLang: project.primaryLanguage,
        burnSubtitles,
        includeAudio,
        colorGrade,
        assets,
        onProgress: (pct, label) => {
          setProgress(pct);
          setProgressLabel(label);
        },
      });
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      setVideoUrl(result.url);
      setVideoMime(result.mimeType);
      setVideoDuration(result.durationSec);

      // Persist compact metadata copy in Asset Library if reasonable size
      if (result.blob.size < 18 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = async () => {
          await onAddAsset({
            id: `asset_vid_${Date.now()}`,
            projectId: project.id,
            kind: 'video',
            name: `${project.title}_EP${episode.episodeNumber}_${subtitleLang}.webm`,
            mimeType: result.mimeType,
            sizeBytes: result.blob.size,
            dataUrl: String(reader.result || ''),
            tags: ['短劇影片', `EP${episode.episodeNumber}`, subtitleLang],
            durationSec: Math.round(result.durationSec),
            language: subtitleLang,
            source: 'composer',
            createdAt: new Date().toISOString(),
          });
        };
        reader.readAsDataURL(result.blob);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '合成影片失敗');
    } finally {
      setRendering(false);
    }
  };

  const handleDispatchComfyVideo = async () => {
    setError('');
    setComfyNotice('');
    const wf =
      workflows.find((w) => w.id === settings.activeVideoWorkflowId) ||
      workflows.find((w) => w.purpose === 'video');
    if (!wf) {
      setError('尚未設定圖生影片 Workflow，請先至「ComfyUI 工作流」上傳或選取影片工作流。');
      return;
    }
    const firstShot = episode.shots[0];
    if (!firstShot) {
      setError('本集尚無分鏡');
      return;
    }
    try {
      const patched = buildPatchedComfyWorkflow(
        wf,
        {},
        {
          prompt: firstShot.visualPrompt,
          negative_prompt: firstShot.negativePrompt,
          filename_prefix: `${project.title}_ep${episode.episodeNumber}`,
        }
      );
      const res = await postJson<{ ok: boolean; result: { prompt_id?: string } }>(
        '/api/comfyui/run',
        {
          serverUrl: settings.comfyServerUrl,
          workflow: patched,
        }
      );
      setComfyNotice(
        `已將第 ${episode.episodeNumber} 集首鏡動態任務派發至 ComfyUI（Prompt ID: ${
          res.result?.prompt_id || 'ok'
        }）。`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ComfyUI 派發失敗');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {project.episodes.map((ep) => (
            <button
              key={ep.id}
              type="button"
              onClick={() => onSelectEpisode(ep.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums ${
                ep.id === episode.id
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              EP {String(ep.episodeNumber).padStart(2, '0')} · {ep.title}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          {episode.shots.length} 鏡 · 預估 {formatShortTime(totalDur)} · 已有配音 {audioCount} 軌
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Preview Stage */}
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-[#ECEEF2] dark:bg-[#0E1117] lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/6 px-5 py-3 text-xs text-slate-600 dark:text-slate-400">
            <span>短劇成片預覽（{project.aspectRatio} · WebM）</span>
            <span className="font-mono tabular-nums">
              {videoDuration > 0 ? formatShortTime(videoDuration) : formatShortTime(totalDur)}
            </span>
          </div>
          <div className="flex min-h-[380px] flex-1 items-center justify-center bg-slate-900 dark:bg-[#07090C] p-6">
            {videoUrl ? (
              <video
                src={videoUrl}
                controls
                playsInline
                className="max-h-[480px] w-full rounded-lg border border-slate-200 dark:border-white/8 object-contain"
              />
            ) : (
              <div className="flex max-w-md flex-col items-center gap-3 text-center">
                <Film className="h-10 w-10 stroke-[1.3] text-slate-600" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  瀏覽器即時影格合成引擎就緒
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  點擊右側「合成短劇影片」，系統將自動依序串接本集分鏡、平滑運鏡、電影調色、交叉淡入轉場、內嵌多語系字幕與 AI 配音軌，輸出可播放與下載的 WebM 短劇成片。
                </p>
              </div>
            )}
          </div>
          {rendering && (
            <div className="border-t border-slate-200/80 dark:border-white/6 px-5 py-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span>{progressLabel}</span>
                <span className="font-mono tabular-nums">{progress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/8 dark:bg-white/8">
                <div
                  className="h-full bg-[#E5A93B] transition-transform duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
          {videoUrl && !rendering && (
            <div className="flex items-center justify-between border-t border-slate-200/80 dark:border-white/6 px-5 py-3">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                已自動同步保存至「資產管理」（{videoMime}）
              </span>
              <a
                href={videoUrl}
                download={`${project.title}_EP${episode.episodeNumber}_${subtitleLang}.webm`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 hover:bg-slate-900/10 dark:hover:bg-white/8"
              >
                <Download className="h-3.5 w-3.5" />
                <span>下載 WebM 影片</span>
              </a>
            </div>
          )}
        </div>

        {/* Render Settings */}
        <div className="space-y-5 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">輸出設定</h3>

          <div>
            <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">字幕與配音語言</label>
            <select
              value={subtitleLang}
              onChange={(e) => setSubtitleLang(e.target.value as LanguageCode)}
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">電影調色氛圍</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'noir', label: '懸疑冷黑' },
                { id: 'warm', label: '琥珀暖調' },
                { id: 'cool', label: '雨夜青藍' },
                { id: 'clean', label: '原片潔淨' },
              ].map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setColorGrade(g.id as 'noir' | 'warm' | 'cool' | 'clean')}
                  className={`rounded-lg border px-3 py-2 text-xs transition-colors ${
                    colorGrade === g.id
                      ? 'border-[#E5A93B]/60 bg-[#E5A93B]/15 dark:bg-[#E5A93B]/12 text-[#784F00] dark:text-[#FDECC4]'
                      : 'border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] text-slate-700 dark:text-slate-300 hover:border-slate-400/80 dark:hover:border-white/20'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200/80 dark:border-white/6 pt-4 text-xs text-slate-800 dark:text-slate-200">
            <label className="flex cursor-pointer items-center justify-between">
              <span>燒錄多語系字幕</span>
              <input
                type="checkbox"
                checked={burnSubtitles}
                onChange={(e) => setBurnSubtitles(e.target.checked)}
                className="h-4 w-4 accent-[#E5A93B]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span>混入已生成 AI 配音軌</span>
              <input
                type="checkbox"
                checked={includeAudio}
                onChange={(e) => setIncludeAudio(e.target.checked)}
                className="h-4 w-4 accent-[#E5A93B]"
              />
            </label>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-200">
              {error}
            </div>
          )}
          {comfyNotice && (
            <div className="rounded-lg border border-[#E5A93B]/30 bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10 px-3 py-2 text-xs text-[#784F00] dark:text-[#FDECC4]">
              {comfyNotice}
            </div>
          )}

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={rendering || episode.shots.length === 0}
              onClick={handleCompose}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#E5A93B] px-4 py-2.5 text-sm font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:opacity-45"
            >
              {rendering ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              <span>{rendering ? '正在即時合成錄製…' : '合成短劇影片'}</span>
            </button>
            <button
              type="button"
              onClick={handleDispatchComfyVideo}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-white/12 px-4 py-2 text-xs text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>派發至外部 ComfyUI 影片工作流</span>
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            合成時間約等於本集總秒數（{formatShortTime(totalDur)}），期間請保持分頁開啟以維持流暢 30fps 編碼。
          </p>
        </div>
      </div>

      {/* Shot Strip */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">本集時間軸影格</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {episode.shots.map((shot) => (
            <div
              key={shot.id}
              className="overflow-hidden rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]"
            >
              <MediaThumb
                src={shot.imageUrl}
                alt={`鏡頭 ${shot.order}`}
                kind="shot"
                className="aspect-[16/10] w-full"
              />
              <div className="space-y-1 p-2.5 text-[11px]">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                  <span>#{String(shot.order).padStart(2, '0')}</span>
                  <span>{shot.durationSec}s</span>
                </div>
                <p className="truncate text-slate-600 dark:text-slate-400">
                  {subtitleLang === project.primaryLanguage
                    ? shot.dialogue || shot.action
                    : shot.translations?.[subtitleLang]?.text || shot.dialogue}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Multilingual Subtitles & Dubbing View (#13) ---------- */
interface DubbingViewProps {
  project: DramaProject;
  activeEpisodeId: string;
  settings: AIProviderSettings;
  assets: MediaAsset[];
  onSelectEpisode: (id: string) => void;
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
  onAddAsset: (asset: MediaAsset) => Promise<void>;
}

export function DubbingView({
  project,
  activeEpisodeId,
  settings,
  assets,
  onSelectEpisode,
  onUpdateProject,
  onAddAsset,
}: DubbingViewProps) {
  const episode = project.episodes.find((ep) => ep.id === activeEpisodeId) || project.episodes[0];
  const [targetLang, setTargetLang] = useState<LanguageCode>('en-US');
  const [defaultVoice, setDefaultVoice] = useState<VoiceName>('Kore');
  const [translating, setTranslating] = useState(false);
  const [ttsBusyId, setTtsBusyId] = useState<string | null>(null);
  const [batchTtsRunning, setBatchTtsRunning] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  if (!episode) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-8 text-sm text-slate-600 dark:text-slate-400">
        尚未建立任何集數。
      </div>
    );
  }

  const getVoiceForSpeaker = (speaker: string): VoiceName => {
    const found = project.characters.find((c) => speaker && c.name.includes(speaker));
    return found?.suggestedVoice || defaultVoice;
  };

  const resolveAudioUrl = (ref?: string) => {
    if (!ref) return '';
    if (ref.startsWith('data:')) return ref;
    return assets.find((a) => a.id === ref)?.dataUrl || '';
  };

  const handleTranslateAll = async () => {
    setTranslating(true);
    setError('');
    setNotice('');
    try {
      const cues = episode.shots
        .filter((s) => s.dialogue?.trim())
        .map((s) => ({
          id: s.id,
          speaker: s.speaker || '旁白',
          text: s.dialogue,
          voiceStyle: s.voiceStyle,
        }));
      if (!cues.length) {
        setError('本集分鏡尚無台詞可供翻譯。');
        return;
      }
      const langLabel = LANGUAGE_OPTIONS.find((l) => l.code === targetLang)?.label || targetLang;
      const res = await postJson<{
        ok: boolean;
        data: { translations: Array<{ id: string; text: string; voiceStyle?: string }> };
      }>('/api/ai/translate-subtitles', {
        targetLanguage: targetLang,
        targetLanguageLabel: langLabel,
        cues,
        projectTitle: project.title,
        config: buildApiConfig(settings),
      });

      const byId = new Map((res.data.translations || []).map((t) => [t.id, t]));
      onUpdateProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        episodes: prev.episodes.map((ep) =>
          ep.id !== episode.id
            ? ep
            : {
                ...ep,
                shots: ep.shots.map((s) => {
                  const t = byId.get(s.id);
                  if (!t) return s;
                  return {
                    ...s,
                    translations: {
                      ...(s.translations || {}),
                      [targetLang]: { text: t.text, voiceStyle: t.voiceStyle },
                    },
                  };
                }),
              }
        ),
      }));
      setNotice(`已完成第 ${episode.episodeNumber} 集 ${byId.size} 句台詞翻譯（${langLabel}）。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '翻譯失敗');
    } finally {
      setTranslating(false);
    }
  };

  const generateOneTts = async (shotId: string, text: string, speaker: string, style: string) => {
    const voice = getVoiceForSpeaker(speaker);
    const { dataUrl, sizeBytes, mimeType } = await generateTtsForText({
      text,
      language: targetLang,
      voice,
      style: style || 'Natural expressive drama voice acting',
      ttsModel: settings.ttsModel,
    });
    const assetId = `asset_tts_${shotId}_${targetLang}_${Date.now()}`;
    await onAddAsset({
      id: assetId,
      projectId: project.id,
      kind: 'audio',
      name: `EP${episode.episodeNumber}_${speaker || '旁白'}_${targetLang}.wav`,
      mimeType,
      sizeBytes,
      dataUrl,
      tags: ['AI配音', `EP${episode.episodeNumber}`, targetLang, speaker || '旁白'],
      linkedEntityId: shotId,
      language: targetLang,
      source: 'tts',
      createdAt: new Date().toISOString(),
    });
    onUpdateProject((prev) => ({
      ...prev,
      episodes: prev.episodes.map((ep) =>
        ep.id !== episode.id
          ? ep
          : {
              ...ep,
              shots: ep.shots.map((s) =>
                s.id !== shotId
                  ? s
                  : {
                      ...s,
                      audioByLang: { ...(s.audioByLang || {}), [targetLang]: assetId },
                    }
              ),
            }
      ),
    }));
  };

  const handleSingleTts = async (shotId: string) => {
    const shot = episode.shots.find((s) => s.id === shotId);
    if (!shot) return;
    const text =
      targetLang === project.primaryLanguage
        ? shot.dialogue
        : shot.translations?.[targetLang]?.text || shot.dialogue;
    if (!text?.trim()) return;
    setTtsBusyId(shotId);
    setError('');
    try {
      await generateOneTts(
        shot.id,
        text,
        shot.speaker,
        shot.translations?.[targetLang]?.voiceStyle || shot.voiceStyle
      );
      setNotice(`已完成鏡頭 #${shot.order} 的 ${targetLang} 配音並加入資產庫。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '配音生成失敗');
    } finally {
      setTtsBusyId(null);
    }
  };

  const handleBatchTts = async () => {
    setBatchTtsRunning(true);
    setError('');
    setNotice('');
    let okCount = 0;
    try {
      for (const shot of episode.shots) {
        const text =
          targetLang === project.primaryLanguage
            ? shot.dialogue
            : shot.translations?.[targetLang]?.text || shot.dialogue;
        if (!text?.trim()) continue;
        setTtsBusyId(shot.id);
        await generateOneTts(
          shot.id,
          text,
          shot.speaker,
          shot.translations?.[targetLang]?.voiceStyle || shot.voiceStyle
        );
        okCount += 1;
      }
      setNotice(`批次配音完成，共生成 ${okCount} 軌 WAV 音訊（${targetLang}）。`);
    } catch (err) {
      setError(`已成功 ${okCount} 軌，後續中斷：${err instanceof Error ? err.message : '錯誤'}`);
    } finally {
      setTtsBusyId(null);
      setBatchTtsRunning(false);
    }
  };

  const togglePlay = (shotId: string, url: string) => {
    if (!url) return;
    if (playingId === shotId && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
      return;
    }
    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
    setPlayingId(shotId);
  };

  let cursor = 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {project.episodes.map((ep) => (
            <button
              key={ep.id}
              type="button"
              onClick={() => onSelectEpisode(ep.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums ${
                ep.id === episode.id
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] text-slate-700 dark:text-slate-300'
              }`}
            >
              EP {String(ep.episodeNumber).padStart(2, '0')}
            </button>
          ))}
          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value as LanguageCode)}
            className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
          >
            {LANGUAGE_OPTIONS.map((l) => (
              <option key={l.code} value={l.code}>
                目標語言：{l.label} ({l.code})
              </option>
            ))}
          </select>
          <select
            value={defaultVoice}
            onChange={(e) => setDefaultVoice(e.target.value as VoiceName)}
            className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                預設聲線：{v.label} ({v.desc})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {targetLang !== project.primaryLanguage && (
            <button
              type="button"
              onClick={handleTranslateAll}
              disabled={translating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 hover:bg-slate-900/6 dark:hover:bg-white/6 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {translating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Languages className="h-3.5 w-3.5" />
              )}
              <span>AI 翻譯本集字幕</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleBatchTts}
            disabled={batchTtsRunning}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3.5 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {batchTtsRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            <span>{batchTtsRunning ? '批次配音中…' : '批次生成 AI 配音'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                generateSrt(episode, targetLang, project.primaryLanguage),
                `${project.title}_EP${episode.episodeNumber}_${targetLang}.srt`,
                'text/plain;charset=utf-8'
              )
            }
            className="rounded-lg border border-slate-300/80 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/6"
          >
            匯出 SRT
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                generateVtt(episode, targetLang, project.primaryLanguage),
                `${project.title}_EP${episode.episodeNumber}_${targetLang}.vtt`,
                'text/vtt;charset=utf-8'
              )
            }
            className="rounded-lg border border-slate-300/80 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/6"
          >
            匯出 VTT
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#E5A93B]/30 bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10 px-4 py-2.5 text-xs text-[#784F00] dark:text-[#FDECC4]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-white/8 text-slate-600 dark:text-slate-400">
              <th className="px-4 py-3 font-medium">時間碼</th>
              <th className="px-4 py-3 font-medium">角色 / 聲線</th>
              <th className="px-4 py-3 font-medium">原文台詞 ({project.primaryLanguage})</th>
              <th className="px-4 py-3 font-medium">目標語言字幕 ({targetLang})</th>
              <th className="px-4 py-3 text-right font-medium">配音音軌</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-white/6">
            {episode.shots.map((shot) => {
              const start = cursor;
              const dur = Math.max(1, Number(shot.durationSec) || 5);
              cursor += dur;
              const audioUrl = resolveAudioUrl(shot.audioByLang?.[targetLang]);
              const translatedText =
                targetLang === project.primaryLanguage
                  ? shot.dialogue
                  : shot.translations?.[targetLang]?.text || '';
              return (
                <tr key={shot.id} className="align-top hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    <div>#{String(shot.order).padStart(2, '0')}</div>
                    <div className="mt-0.5 text-slate-500">
                      {formatSrtTime(start + 0.15).slice(3, 8)} →{' '}
                      {formatSrtTime(start + dur - 0.15).slice(3, 8)}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-medium text-slate-800 dark:text-slate-200">{shot.speaker || '旁白'}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {getVoiceForSpeaker(shot.speaker)}
                    </div>
                  </td>
                  <td className="max-w-xs px-4 py-3 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {shot.dialogue || '（無對白）'}
                  </td>
                  <td className="min-w-[260px] px-4 py-3">
                    {targetLang === project.primaryLanguage ? (
                      <textarea
                        rows={2}
                        value={shot.dialogue}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            episodes: prev.episodes.map((ep) =>
                              ep.id !== episode.id
                                ? ep
                                : {
                                    ...ep,
                                    shots: ep.shots.map((s) =>
                                      s.id === shot.id ? { ...s, dialogue: e.target.value } : s
                                    ),
                                  }
                            ),
                          }))
                        }
                        className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                      />
                    ) : (
                      <textarea
                        rows={2}
                        value={translatedText}
                        placeholder="點擊上方「AI 翻譯本集字幕」或手動輸入"
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            episodes: prev.episodes.map((ep) =>
                              ep.id !== episode.id
                                ? ep
                                : {
                                    ...ep,
                                    shots: ep.shots.map((s) =>
                                      s.id !== shot.id
                                        ? s
                                        : {
                                            ...s,
                                            translations: {
                                              ...(s.translations || {}),
                                              [targetLang]: {
                                                ...(s.translations?.[targetLang] || {}),
                                                text: e.target.value,
                                              },
                                            },
                                          }
                                    ),
                                  }
                            ),
                          }))
                        }
                        className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-[#784F00] dark:text-[#FDECC4] placeholder:text-slate-600 focus:border-[#E5A93B] focus:outline-none"
                      />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {audioUrl && (
                        <>
                          <button
                            type="button"
                            onClick={() => togglePlay(shot.id, audioUrl)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 dark:border-white/12 text-[#9A6700] dark:text-[#E5A93B] hover:bg-slate-900/6 dark:hover:bg-white/6"
                            title="播放配音"
                          >
                            {playingId === shot.id ? (
                              <Square className="h-3 w-3" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              triggerDataUrlDownload(
                                audioUrl,
                                `EP${episode.episodeNumber}_shot${shot.order}_${targetLang}.wav`
                              )
                            }
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/6"
                            title="下載 WAV"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={ttsBusyId === shot.id || (!shot.dialogue && !translatedText)}
                        onClick={() => handleSingleTts(shot.id)}
                        className="rounded-md bg-slate-900/8 dark:bg-white/8 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 transition-colors hover:bg-[#E5A93B] hover:text-[#111215] disabled:opacity-40"
                      >
                        {ttsBusyId === shot.id ? '生成中…' : audioUrl ? '重配音' : '生成配音'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
