import { useState } from 'react';
import { ArrowRight, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  AUDIENCE_AGE_OPTIONS,
  AUDIENCE_GENDER_OPTIONS,
  BACKGROUND_PRESETS,
  CREATION_LANGUAGE_OPTIONS,
  ENDING_PRESETS,
  PROJECT_CATEGORIES,
  PROJECT_STATUS_OPTIONS,
  STYLE_PRESETS,
  TONE_PRESETS,
  type AIProviderSettings,
  type AspectRatio,
  type DramaProject,
  type Episode,
  type LanguageCode,
  type ProjectStatus,
  type StudioView,
} from '../types';
import { buildApiConfig, postJson } from '../lib/api';
import { buildVersion } from '../lib/seed';
import { MediaThumb } from './MediaThumb';
import { PresetSelectWithCustom } from './PresetSelectWithCustom';

interface OverviewViewProps {
  projects: DramaProject[];
  project: DramaProject;
  settings: AIProviderSettings;
  onSelectProject: (id: string) => void;
  onCreateProject: (newProj: DramaProject) => void;
  onDeleteProject: (id: string) => void;
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
  onNavigate: (view: StudioView) => void;
  onOpenEpisode: (episodeId: string) => void;
}

const LOGLINE_SPARKS = [
  '一名能聽見遺物記憶的修復師，在拍賣會上修復了一把染血古琴，卻發現琴音裡記錄著自己明天的死亡。',
  '社畜實習生意外綁定一間只在凌晨三點營業的便利商店，每位客人都能用十秒未來換一碗熱湯。',
  '失勢的宮廷畫師被召入冷宮畫廢后肖像，卻在畫布底層發現先帝遺詔與一場奪嫡陰謀。',
  '台北老公寓頂樓住著一名永遠停在 2016 年的廣播主持人，某晚她接通了一通來自十年後的求救電話。',
];

export function OverviewView({
  projects,
  project,
  settings,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onUpdateProject,
  onNavigate,
  onOpenEpisode,
}: OverviewViewProps) {
  const [premise, setPremise] = useState('');
  const [style, setStyle] = useState<string>(STYLE_PRESETS[0]);
  const [background, setBackground] = useState<string>(BACKGROUND_PRESETS[0]);
  const [episodeCount, setEpisodeCount] = useState(6);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [durationSec, setDurationSec] = useState(60);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const handleGenerateFromPremise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!premise.trim() || generating) return;
    setGenerating(true);
    setError('');
    try {
      const res = await postJson<{
        ok: boolean;
        data: {
          title: string;
          logline: string;
          synopsis: string;
          tone: string;
          worldBackground: string;
          visualStyle: string;
          episodeOutlines: Array<{
            episodeNumber: number;
            title: string;
            summary: string;
            hook: string;
          }>;
          characters: Array<{
            name: string;
            role: string;
            age: string;
            appearance: string;
            outfit: string;
            personality: string;
            voicePersona: string;
            suggestedVoice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
            visualPrompt: string;
            negativePrompt: string;
          }>;
          locations: Array<{
            name: string;
            timeOfDay: string;
            mood: string;
            description: string;
            visualPrompt: string;
            negativePrompt: string;
          }>;
          props: Array<{
            name: string;
            significance: string;
            material: string;
            visualPrompt: string;
            negativePrompt: string;
          }>;
        };
      }>('/api/ai/premise-expand', {
        premise: premise.trim(),
        style,
        background,
        episodeCount,
        aspectRatio,
        episodeDurationSec: durationSec,
        language: settings.defaultLanguage,
        config: buildApiConfig(settings),
      });

      const d = res.data;
      const now = new Date().toISOString();
      const episodes: Episode[] = (d.episodeOutlines || []).map((ep, idx) => ({
        id: `ep_${Date.now()}_${idx + 1}`,
        episodeNumber: ep.episodeNumber || idx + 1,
        title: ep.title || `第 ${idx + 1} 集`,
        summary: ep.summary || '',
        hook: ep.hook || '',
        scriptMarkdown: '',
        shots: [],
        targetDurationSec: durationSec,
        updatedAt: now,
      }));

      const snapshot = {
        title: d.title || '未命名短劇',
        logline: d.logline || premise.trim(),
        synopsis: d.synopsis || '',
        tone: d.tone || '',
        visualStyle: d.visualStyle || style,
        worldBackground: d.worldBackground || background,
        episodeCount,
        aspectRatio,
        episodeDurationSec: durationSec,
        primaryLanguage: settings.defaultLanguage,
        characters: (d.characters || []).map((c, i) => ({
          ...c,
          id: `char_${Date.now()}_${i}`,
        })),
        locations: (d.locations || []).map((l, i) => ({
          ...l,
          id: `loc_${Date.now()}_${i}`,
        })),
        props: (d.props || []).map((p, i) => ({
          ...p,
          id: `prop_${Date.now()}_${i}`,
        })),
        episodes:
          episodes.length > 0
            ? episodes
            : [
                {
                  id: `ep_${Date.now()}_1`,
                  episodeNumber: 1,
                  title: '序幕',
                  summary: d.logline || premise.trim(),
                  hook: '',
                  scriptMarkdown: '',
                  shots: [],
                  targetDurationSec: durationSec,
                  updatedAt: now,
                },
              ],
      };

      const newProject: DramaProject = {
        ...snapshot,
        id: `proj_${Date.now()}`,
        createdAt: now,
        updatedAt: now,
        versions: [buildVersion(snapshot, 'v1.0 一句話立項', `來源構想：${premise.trim().slice(0, 40)}`)],
        chatHistory: [
          {
            id: `msg_${Date.now()}`,
            role: 'assistant',
            content: `已完成《${snapshot.title}》的企劃藍圖，包含 ${snapshot.characters.length} 位角色、${snapshot.locations.length} 個場地與 ${snapshot.episodes.length} 集分集大綱。你可以直接前往「劇本與分鏡」生成第一集完整劇本！`,
            createdAt: now,
          },
        ],
      };

      onCreateProject(newProject);
      setPremise('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成企劃失敗，請檢查 API 設定後重試');
    } finally {
      setGenerating(false);
    }
  };

  const totalShots = project.episodes.reduce((acc, ep) => acc + ep.shots.length, 0);

  return (
    <div className="space-y-10">
      {/* One-Sentence Premise Launcher (#2 & #3) */}
      <section className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6 lg:p-8">
        <div className="mb-5 flex flex-col gap-1.5">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            由一句話開始創作新短劇
          </h2>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            輸入核心衝突或腦洞，設定視覺風格、時代背景與集數，AI 將自動生成劇名、角色聖經、場景道具提示詞與分集大綱。
          </p>
        </div>

        <form onSubmit={handleGenerateFromPremise} className="space-y-5">
          <div>
            <label htmlFor="premise-input" className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
              一句話故事構想
            </label>
            <textarea
              id="premise-input"
              rows={2}
              value={premise}
              onChange={(e) => setPremise(e.target.value)}
              placeholder="例如：深夜台北巷弄裡的茶館只接待失眠者，直到一名鐘錶師帶著倒走的黃銅懷錶找上門……"
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="text-slate-500">靈感範例：</span>
              {LOGLINE_SPARKS.map((spark, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPremise(spark)}
                  className="text-left text-slate-600 dark:text-slate-400 underline decoration-slate-400/50 dark:decoration-white/15 underline-offset-4 transition-colors hover:text-[#9A6700] dark:hover:text-[#E5A93B] hover:decoration-[#E5A93B]/60"
                >
                  範例 {i + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">視覺風格</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value)}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
              >
                {STYLE_PRESETS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">時代與背景</label>
              <select
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
              >
                {BACKGROUND_PRESETS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">總集數</label>
              <input
                type="number"
                min={1}
                max={60}
                value={episodeCount}
                onChange={(e) => setEpisodeCount(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">畫面比例</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
              >
                <option value="9:16">9:16 直式短劇</option>
                <option value="16:9">16:9 橫式電影</option>
                <option value="1:1">1:1 方形社群</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">單集目標秒數</label>
              <input
                type="number"
                min={15}
                max={300}
                step={15}
                value={durationSec}
                onChange={(e) => setDurationSec(Math.min(300, Math.max(15, Number(e.target.value) || 60)))}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-700 dark:text-red-200">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              使用引擎：{settings.provider === 'gemini' ? `Gemini (${settings.model})` : `${settings.provider} (${settings.model})`}
            </span>
            <button
              type="submit"
              disabled={generating || !premise.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>正在生成企劃藍圖…</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>生成短劇企劃</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Active Project Showcase & Config */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] lg:col-span-5">
          <MediaThumb
            src={project.coverImageUrl || project.locations[0]?.referenceImageUrl}
            alt={project.title}
            kind="location"
            className="aspect-[16/10] w-full lg:h-full lg:aspect-auto"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10]/90 via-[#0B0D10]/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6">
            <p className="text-xs text-slate-200">
              {project.visualStyle} · {project.worldBackground}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              {project.title}
            </h1>
            <p className="mt-2 line-clamp-2 text-sm text-slate-200/90">{project.logline}</p>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6 lg:col-span-7">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">專案設定與總綱</h2>
              <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>{project.episodeCount} 集規劃</span>
                <span aria-hidden="true">·</span>
                <span>{totalShots} 個分鏡</span>
                <span aria-hidden="true">·</span>
                <span>{project.characters.length} 角色</span>
                <span aria-hidden="true">·</span>
                <span>{project.versions.length} 版本</span>
              </div>
            </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">劇名</label>
                  <input
                    value={project.title}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        title: e.target.value,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">專案狀態</label>
                    <select
                      value={project.status || 'active'}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          status: e.target.value as ProjectStatus,
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                    >
                      {PROJECT_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">语言</label>
                    <select
                      value={project.primaryLanguage === 'en-US' ? 'en-US' : 'zh-TW'}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          primaryLanguage: e.target.value as LanguageCode,
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                    >
                      {CREATION_LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <PresetSelectWithCustom
                  label="專案類型"
                  options={PROJECT_CATEGORIES}
                  value={project.category || '悬疑'}
                  onChange={(next) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      category: next,
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                />
                <PresetSelectWithCustom
                  label="視覺風格"
                  options={STYLE_PRESETS}
                  value={project.visualStyle}
                  onChange={(next) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      visualStyle: next,
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                />
                <div className="space-y-1.5">
                  <label className="block text-xs text-slate-600 dark:text-slate-400">世界觀背景</label>
                  <input
                    value={project.worldBackground}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        worldBackground: e.target.value,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-slate-600 dark:text-slate-400">受众性别</label>
                  <select
                    value={project.audienceGender || '不限'}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        audienceGender: e.target.value,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  >
                    {AUDIENCE_GENDER_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <PresetSelectWithCustom
                  label="受众年龄"
                  options={AUDIENCE_AGE_OPTIONS}
                  value={project.audienceAge || '青年'}
                  onChange={(next) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      audienceAge: next,
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                />
                <PresetSelectWithCustom
                  label="调性"
                  options={TONE_PRESETS}
                  value={project.tone || '爽'}
                  onChange={(next) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      tone: next,
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                />
                <PresetSelectWithCustom
                  label="结局"
                  options={ENDING_PRESETS}
                  value={project.endingType || 'HE 好结局'}
                  onChange={(next) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      endingType: next,
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">畫面比例</label>
                  <select
                    value={project.aspectRatio}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        aspectRatio: e.target.value as AspectRatio,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  >
                    <option value="9:16">9:16</option>
                    <option value="16:9">16:9</option>
                    <option value="1:1">1:1</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">總集數</label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={project.episodeCount}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        episodeCount: Math.max(1, Number(e.target.value) || 1),
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-slate-600 dark:text-slate-400">每集时长（分钟）</label>
                  <div className="flex gap-2">
                    <select
                      value={project.episodeDurationMode || 'custom'}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          episodeDurationMode: e.target.value as 'auto' | 'custom',
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                    >
                      <option value="auto">模型决定</option>
                      <option value="custom">自定义</option>
                    </select>
                    {(project.episodeDurationMode || 'custom') === 'custom' && (
                      <input
                        type="number"
                        min={0.5}
                        max={30}
                        step={0.5}
                        value={Math.round(((project.episodeDurationSec || 120) / 60) * 10) / 10}
                        onChange={(e) => {
                          const mins = Math.min(30, Math.max(0.5, Number(e.target.value) || 1));
                          onUpdateProject((prev) => ({
                            ...prev,
                            episodeDurationSec: Math.round(mins * 60),
                            updatedAt: new Date().toISOString(),
                          }));
                        }}
                        className="w-20 shrink-0 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
                      />
                    )}
                  </div>
                </div>
              </div>

            <div>
              <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">故事總綱</label>
              <textarea
                rows={2}
                value={project.synopsis}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    synopsis: e.target.value,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">導演筆記與視覺備忘</label>
              <textarea
                rows={2}
                value={project.directorNotes || ''}
                placeholder="記錄色盤、鏡頭語言、剪輯節奏或跨集伏筆…"
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    directorNotes: e.target.value,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300 focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-200/80 dark:border-white/6 pt-4">
            <button
              type="button"
              onClick={() => onNavigate('script')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-sm font-medium text-[#111215] transition-colors hover:bg-[#F0BC55] whitespace-nowrap shrink-0"
            >
              <span>進入劇本與分鏡</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bible')}
              className="rounded-lg border border-slate-300 dark:border-white/12 px-4 py-2 text-sm text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 whitespace-nowrap shrink-0"
            >
              角色與場地道具
            </button>
            <button
              type="button"
              onClick={() => onNavigate('video')}
              className="rounded-lg border border-slate-300 dark:border-white/12 px-4 py-2 text-sm text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 whitespace-nowrap shrink-0"
            >
              合成短劇影片
            </button>
          </div>
        </div>
      </section>

      {/* Episode Directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">分集大綱與進度</h2>
          <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            已規劃 {project.episodes.length} / {project.episodeCount} 集
          </span>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-white/6 overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]">
          {project.episodes.map((ep) => (
            <button
              key={ep.id}
              type="button"
              onClick={() => {
                onOpenEpisode(ep.id);
                onNavigate('script');
              }}
              className="flex w-full flex-col gap-2 px-5 py-4 text-left transition-colors hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-3 text-sm">
                  <span className="font-mono text-xs text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                    EP {String(ep.episodeNumber).padStart(2, '0')}
                  </span>
                  <span className="truncate font-medium text-slate-900 dark:text-slate-100">{ep.title}</span>
                </div>
                <p className="line-clamp-1 text-xs text-slate-600 dark:text-slate-400">{ep.summary}</p>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>{ep.shots.length} 鏡</span>
                <span aria-hidden="true">·</span>
                <span>{ep.shots.reduce((a, s) => a + (s.durationSec || 0), 0)}s</span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Project Library */}
      {projects.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">專案庫</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => {
              const isCurrent = p.id === project.id;
              return (
                <div
                  key={p.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-[#E5A93B]/50 bg-[#F8F9FB] dark:bg-[#161A22]'
                      : 'border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] hover:border-slate-300 dark:hover:border-white/15'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProject(p.id)}
                    className="space-y-1.5 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {p.title}
                      </span>
                      {isCurrent && (
                        <span className="shrink-0 text-[11px] font-medium text-[#9A6700] dark:text-[#E5A93B]">
                          開啟中
                        </span>
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{p.logline}</p>
                    <p className="pt-1 text-xs text-slate-500 tabular-nums">
                      {p.visualStyle} · {p.episodeCount} 集 · {p.aspectRatio}
                    </p>
                  </button>
                  {projects.length > 1 && (
                    <div className="mt-3 flex justify-end border-t border-slate-200/80 dark:border-white/6 pt-2">
                      <button
                        type="button"
                        onClick={() => onDeleteProject(p.id)}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 transition-colors hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>刪除</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
