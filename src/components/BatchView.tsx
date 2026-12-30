import { useRef, useState } from 'react';
import { Check, Loader2, Pause, Play, RotateCcw } from 'lucide-react';
import type {
  AIProviderSettings,
  BatchJobItem,
  BatchStepKey,
  DramaProject,
  LanguageCode,
  MediaAsset,
} from '../types';
import { buildApiConfig, generateTtsForText, postJson } from '../lib/api';

interface BatchViewProps {
  project: DramaProject;
  settings: AIProviderSettings;
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
  onAddAsset: (asset: MediaAsset) => Promise<void>;
  onCreateSnapshotBeforeChange: (label: string, note: string) => void;
}

const STEP_META: Array<{ key: BatchStepKey; label: string; desc: string }> = [
  { key: 'script', label: '劇本與分鏡生成', desc: '依大綱補齊尚未撰寫的分集劇本與鏡頭表' },
  { key: 'biblePrompts', label: '設定聖經提示詞優化', desc: '統一角色、場地、道具的英文 ComfyUI Prompt' },
  { key: 'subtitles', label: '多語系字幕翻譯', desc: '自動將本集台詞翻譯為目標語系字幕' },
  { key: 'tts', label: 'AI 配音軌量產', desc: '依角色聲線逐鏡生成 WAV 配音並存資產庫' },
];

export function BatchView({
  project,
  settings,
  onUpdateProject,
  onAddAsset,
  onCreateSnapshotBeforeChange,
}: BatchViewProps) {
  const [selectedEpIds, setSelectedEpIds] = useState<string[]>(
    project.episodes.map((e) => e.id)
  );
  const [enabledSteps, setEnabledSteps] = useState<BatchStepKey[]>([
    'script',
    'subtitles',
  ]);
  const [reviewMode, setReviewMode] = useState(true);
  const [targetLang, setTargetLang] = useState<LanguageCode>('en-US');
  const [jobs, setJobs] = useState<BatchJobItem[]>([]);
  const [running, setRunning] = useState(false);
  const [awaitingApprovalId, setAwaitingApprovalId] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const pauseRef = useRef(false);
  const approvalResolverRef = useRef<(() => void) | null>(null);

  const appendLog = (msg: string) => {
    const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
    setLogs((prev) => [`[${time}] ${msg}`, ...prev].slice(0, 60));
  };

  const toggleEp = (id: string) => {
    setSelectedEpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleStep = (key: BatchStepKey) => {
    setEnabledSteps((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const updateJob = (id: string, patch: Partial<BatchJobItem>) => {
    setJobs((prev) =>
      prev.map((j) =>
        j.id === id ? { ...j, ...patch, updatedAt: new Date().toISOString() } : j
      )
    );
  };

  const executeJob = async (job: BatchJobItem) => {
    const ep = project.episodes.find((e) => e.id === job.episodeId);
    if (!ep) throw new Error('找不到對應集數');

    if (job.step === 'script') {
      const res = await postJson<{
        ok: boolean;
        data: { scriptMarkdown: string; shots: Array<Record<string, unknown>> };
      }>('/api/ai/generate-episode', {
        projectTitle: project.title,
        logline: project.logline,
        visualStyle: project.visualStyle,
        worldBackground: project.worldBackground,
        aspectRatio: project.aspectRatio,
        episodeNumber: ep.episodeNumber,
        episodeTitle: ep.title,
        episodeSummary: ep.summary,
        episodeHook: ep.hook,
        targetDurationSec: ep.targetDurationSec,
        characters: project.characters,
        locations: project.locations,
        props: project.props,
        shotCount: 8,
        config: buildApiConfig(settings),
      });
      onUpdateProject((prev) => ({
        ...prev,
        episodes: prev.episodes.map((item) =>
          item.id !== ep.id
            ? item
            : {
                ...item,
                scriptMarkdown: res.data.scriptMarkdown || item.scriptMarkdown,
                shots: (res.data.shots || []).map((s, idx) => ({
                  id: `shot_b_${Date.now()}_${idx}`,
                  order: idx + 1,
                  sceneHeading: String(s.sceneHeading || `場次 ${idx + 1}`),
                  durationSec: Math.max(2, Number(s.durationSec) || 5),
                  framing: String(s.framing || '中景'),
                  cameraMotion: (['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'static'].includes(
                    String(s.cameraMotion)
                  )
                    ? String(s.cameraMotion)
                    : 'zoom-in') as 'zoom-in',
                  cameraNote: String(s.cameraNote || ''),
                  action: String(s.action || ''),
                  dialogue: String(s.dialogue || ''),
                  speaker: String(s.speaker || ''),
                  voiceStyle: String(s.voiceStyle || ''),
                  audioNote: String(s.audioNote || ''),
                  characterNames: (s.characterNames as string[]) || [],
                  locationName: String(s.locationName || ''),
                  propNames: (s.propNames as string[]) || [],
                  visualPrompt: String(s.visualPrompt || ''),
                  negativePrompt: String(s.negativePrompt || 'lowres, blurry, watermark, text'),
                  status: 'ready',
                })),
              }
        ),
      }));
      return `已生成劇本與 ${(res.data.shots || []).length} 個分鏡`;
    }

    if (job.step === 'biblePrompts') {
      const items = project.characters.map((c) => ({
        id: c.id,
        name: c.name,
        description: `${c.role}, ${c.appearance}, ${c.outfit}`,
      }));
      if (!items.length) return '無角色需優化';
      const res = await postJson<{
        ok: boolean;
        data: { results: Array<{ id: string; visualPrompt: string; negativePrompt: string }> };
      }>('/api/ai/generate-bible-prompts', {
        items,
        category: 'character',
        visualStyle: project.visualStyle,
        config: buildApiConfig(settings),
      });
      const map = new Map((res.data.results || []).map((r) => [r.id, r]));
      onUpdateProject((prev) => ({
        ...prev,
        characters: prev.characters.map((c) => (map.has(c.id) ? { ...c, ...map.get(c.id)! } : c)),
      }));
      return `已更新 ${map.size} 位角色英文 Prompt`;
    }

    if (job.step === 'subtitles') {
      const cues = ep.shots
        .filter((s) => s.dialogue?.trim())
        .map((s) => ({ id: s.id, speaker: s.speaker || '旁白', text: s.dialogue }));
      if (!cues.length) return '本集尚無台詞（略過翻譯）';
      const res = await postJson<{
        ok: boolean;
        data: { translations: Array<{ id: string; text: string; voiceStyle?: string }> };
      }>('/api/ai/translate-subtitles', {
        targetLanguage: targetLang,
        targetLanguageLabel: targetLang,
        cues,
        projectTitle: project.title,
        config: buildApiConfig(settings),
      });
      const map = new Map((res.data.translations || []).map((t) => [t.id, t]));
      onUpdateProject((prev) => ({
        ...prev,
        episodes: prev.episodes.map((item) =>
          item.id !== ep.id
            ? item
            : {
                ...item,
                shots: item.shots.map((s) => {
                  const t = map.get(s.id);
                  return t
                    ? {
                        ...s,
                        translations: {
                          ...(s.translations || {}),
                          [targetLang]: { text: t.text, voiceStyle: t.voiceStyle },
                        },
                      }
                    : s;
                }),
              }
        ),
      }));
      return `完成 ${map.size} 句字幕翻譯 (${targetLang})`;
    }

    if (job.step === 'tts') {
      let generated = 0;
      for (const s of ep.shots) {
        const text = s.translations?.[targetLang]?.text || s.dialogue;
        if (!text?.trim()) continue;
        const { dataUrl, sizeBytes, mimeType } = await generateTtsForText({
          text,
          language: targetLang,
          voice: 'Kore',
          style: s.voiceStyle || 'Natural drama voice acting',
          ttsModel: settings.ttsModel,
        });
        const assetId = `asset_b_tts_${s.id}_${Date.now()}`;
        await onAddAsset({
          id: assetId,
          projectId: project.id,
          kind: 'audio',
          name: `EP${ep.episodeNumber}_${s.speaker || '旁白'}_${targetLang}.wav`,
          mimeType,
          sizeBytes,
          dataUrl,
          tags: ['量產配音', `EP${ep.episodeNumber}`, targetLang],
          linkedEntityId: s.id,
          language: targetLang,
          source: 'tts',
          createdAt: new Date().toISOString(),
        });
        generated += 1;
      }
      return `完成 ${generated} 軌配音音檔`;
    }

    return '已完成';
  };

  const handleStartBatch = async () => {
    const targetEps = project.episodes.filter((e) => selectedEpIds.includes(e.id));
    if (!targetEps.length || !enabledSteps.length) return;

    onCreateSnapshotBeforeChange('量產執行前快照', '半自動量產啟動前自動建立備份');

    const queue: BatchJobItem[] = [];
    for (const ep of targetEps) {
      for (const stepKey of enabledSteps) {
        const meta = STEP_META.find((m) => m.key === stepKey)!;
        queue.push({
          id: `job_${ep.id}_${stepKey}_${Date.now()}`,
          episodeId: ep.id,
          episodeNumber: ep.episodeNumber,
          episodeTitle: ep.title,
          step: stepKey,
          stepLabel: meta.label,
          status: 'pending',
          updatedAt: new Date().toISOString(),
        });
      }
    }

    setJobs(queue);
    setRunning(true);
    pauseRef.current = false;
    appendLog(`建立量產佇列，共 ${queue.length} 項任務（${reviewMode ? '半自動審核模式' : '連續模式'}）`);

    for (const job of queue) {
      if (pauseRef.current) {
        appendLog('量產已手動暫停');
        break;
      }
      updateJob(job.id, { status: 'running', message: '執行中…' });
      appendLog(`開始 EP${job.episodeNumber} — ${job.stepLabel}`);
      try {
        const msg = await executeJob(job);
        if (reviewMode && job.step === 'script') {
          updateJob(job.id, { status: 'awaiting_review', message: `${msg} · 等待人工審核` });
          setAwaitingApprovalId(job.id);
          appendLog(`EP${job.episodeNumber} 劇本已產出，暫停等待審核放行`);
          await new Promise<void>((resolve) => {
            approvalResolverRef.current = resolve;
          });
          setAwaitingApprovalId(null);
          updateJob(job.id, { status: 'completed', message: `${msg}（已核准）` });
        } else {
          updateJob(job.id, { status: 'completed', message: msg });
          appendLog(`完成 EP${job.episodeNumber} — ${job.stepLabel}：${msg}`);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '執行失敗';
        updateJob(job.id, { status: 'failed', message: errMsg });
        appendLog(`失敗 EP${job.episodeNumber} — ${job.stepLabel}：${errMsg}`);
      }
    }

    setRunning(false);
    approvalResolverRef.current = null;
    setAwaitingApprovalId(null);
  };

  const approveCurrent = () => {
    approvalResolverRef.current?.();
    approvalResolverRef.current = null;
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">半自動量產管線</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              勾選目標集數與自動化步驟，開啟「人工審核閘門」後每產出劇本會暫停確認再往下執行。
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">1. 選擇目標集數</p>
            <div className="space-y-1.5">
              {project.episodes.map((ep) => (
                <label
                  key={ep.id}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 hover:border-slate-400/80 dark:hover:border-white/20"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedEpIds.includes(ep.id)}
                      onChange={() => toggleEp(ep.id)}
                      className="h-3.5 w-3.5 accent-[#E5A93B]"
                    />
                    <span className="font-mono text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                      EP {String(ep.episodeNumber).padStart(2, '0')}
                    </span>
                    <span className="truncate">{ep.title}</span>
                  </span>
                  <span className="text-slate-500 tabular-nums">{ep.shots.length} 鏡</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">2. 選擇量產步驟</p>
            <div className="space-y-1.5">
              {STEP_META.map((step) => (
                <label
                  key={step.key}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={enabledSteps.includes(step.key)}
                    onChange={() => toggleStep(step.key)}
                    className="mt-0.5 h-3.5 w-3.5 accent-[#E5A93B]"
                  />
                  <span>
                    <span className="block font-medium text-slate-800 dark:text-slate-200">{step.label}</span>
                    <span className="block text-[11px] text-slate-500">{step.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200/80 dark:border-white/6 pt-4 text-xs text-slate-800 dark:text-slate-200">
            <span>字幕／配音目標語言</span>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value as LanguageCode)}
              className="rounded-md border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="zh-TW">繁體中文 (zh-TW)</option>
              <option value="en-US">英文 (en-US)</option>
              <option value="ja-JP">日文 (ja-JP)</option>
              <option value="ko-KR">韓文 (ko-KR)</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-center justify-between text-xs text-slate-800 dark:text-slate-200">
            <span>半自動人工審核模式（劇本完成後暫停確認）</span>
            <input
              type="checkbox"
              checked={reviewMode}
              onChange={(e) => setReviewMode(e.target.checked)}
              className="h-4 w-4 accent-[#E5A93B]"
            />
          </label>

          <div className="flex gap-2">
            {!running ? (
              <button
                type="button"
                disabled={!selectedEpIds.length || !enabledSteps.length}
                onClick={handleStartBatch}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#E5A93B] py-2.5 text-sm font-semibold text-[#111215] hover:bg-[#F0BC55] disabled:opacity-45"
              >
                <Play className="h-4 w-4" />
                <span>啟動量產佇列</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  pauseRef.current = true;
                  approvalResolverRef.current?.();
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-white/15 py-2.5 text-sm text-slate-900 dark:text-slate-100 hover:bg-slate-900/10 dark:hover:bg-white/8"
              >
                <Pause className="h-4 w-4" />
                <span>停止佇列</span>
              </button>
            )}
          </div>
        </div>

        {/* Queue & Log */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">執行佇列</h3>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {jobs.filter((j) => j.status === 'completed').length} / {jobs.length}
              </span>
            </div>

            {jobs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                設定左側集數與步驟後點擊「啟動量產佇列」，任務進度將即時顯示於此。
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/6">
                {jobs.map((job) => (
                  <div key={job.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                          EP {String(job.episodeNumber).padStart(2, '0')}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">{job.stepLabel}</span>
                      </div>
                      {job.message && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">{job.message}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {job.status === 'awaiting_review' && awaitingApprovalId === job.id ? (
                        <button
                          type="button"
                          onClick={approveCurrent}
                          className="inline-flex items-center gap-1 rounded-md bg-[#E5A93B] px-3 py-1 text-xs font-semibold text-[#111215]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>核准並繼續</span>
                        </button>
                      ) : job.status === 'running' ? (
                        <span className="inline-flex items-center gap-1 text-[#9A6700] dark:text-[#E5A93B]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          執行中
                        </span>
                      ) : job.status === 'completed' ? (
                        <span className="text-emerald-700 dark:text-emerald-400">完成</span>
                      ) : job.status === 'failed' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            updateJob(job.id, { status: 'running', message: '重試中…' });
                            try {
                              const msg = await executeJob(job);
                              updateJob(job.id, { status: 'completed', message: msg });
                            } catch (e) {
                              updateJob(job.id, {
                                status: 'failed',
                                message: e instanceof Error ? e.message : '失敗',
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>重試</span>
                        </button>
                      ) : (
                        <span className="text-slate-500">待處理</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">執行紀錄</h3>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
              {logs.length === 0 ? (
                <span className="text-slate-600">尚無執行紀錄</span>
              ) : (
                logs.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
