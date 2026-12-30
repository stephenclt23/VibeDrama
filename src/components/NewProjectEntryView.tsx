import { useRef, useState } from 'react';
import {
  ArrowRight,
  FileText,
  FolderOpen,
  Loader2,
  Plus,
  Upload,
} from 'lucide-react';
import {
  AUDIENCE_AGE_OPTIONS,
  AUDIENCE_GENDER_OPTIONS,
  BACKGROUND_PRESETS,
  CREATION_LANGUAGE_OPTIONS,
  CUSTOM_OPTION_LABEL,
  ENDING_PRESETS,
  PROJECT_CATEGORIES,
  STYLE_PRESETS,
  TONE_PRESETS,
  type AIProviderSettings,
  type AspectRatio,
  type CameraMotion,
  type DramaProject,
  type Episode,
  type LanguageCode,
  type ShotItem,
  type StudioView,
} from '../types';
import { buildApiConfig, postJson } from '../lib/api';
import { buildVersion } from '../lib/seed';
import { MediaThumb } from './MediaThumb';
import { PresetSelectWithCustom } from './PresetSelectWithCustom';

type EntryMode = 'ai' | 'blank' | 'import';

interface NewProjectEntryViewProps {
  projects: DramaProject[];
  settings: AIProviderSettings;
  onCreateProject: (newProj: DramaProject, targetView?: StudioView) => void;
  onOpenProject: (id: string, targetView?: StudioView) => void;
  onNavigate: (view: StudioView) => void;
}

const LOGLINE_SPARKS = [
  {
    label: '悬疑修复师',
    category: '悬疑',
    style: '写实电影',
    background: '當代台北都會雨夜',
    audienceGender: '不限',
    audienceAge: '青年',
    tone: '暗黑',
    endingType: 'OE 开放结局',
    text: '一名能聽見遺物記憶的修復師，在拍賣會上修復了一把染血古琴，卻發現琴音裡記錄著自己明天的死亡。',
  },
  {
    label: '重生复仇',
    category: '重生',
    style: '韩系唯美',
    background: '現代豪門商戰集團',
    audienceGender: '女性',
    audienceAge: '青年',
    tone: '爽',
    endingType: 'HE 好结局',
    text: '被未婚夫與繼妹聯手陷害的前任財團千金，重生回到訂婚宴前三小時，決定一步步奪回屬於自己的一切。',
  },
  {
    label: '古装宫斗',
    category: '宫斗',
    style: '新国风',
    background: '架空古代京城王朝',
    audienceGender: '女性',
    audienceAge: '青年',
    tone: '甜虐',
    endingType: 'HE 好结局',
    text: '失勢的宮廷畫師被召入冷宮畫廢后肖像，卻在畫布底層發現先帝遺詔與一場奪嫡陰謀。',
  },
  {
    label: '末日穿越',
    category: '末日',
    style: '赛博朋克',
    background: '2045 近未來亞洲港都',
    audienceGender: '男性',
    audienceAge: '青年',
    tone: '燃',
    endingType: 'OE 开放结局',
    text: '普通維修工意外穿越到資源枯竭的 2045 年港都，覺醒能改寫機械核心的能力，必須在七天內拯救最後一座避難所。',
  },
];

const WORKFLOW_STEPS: Array<{
  step: string;
  title: string;
  desc: string;
  target: StudioView;
}> = [
  {
    step: '01',
    title: '立項企劃',
    desc: '由一句話或手動建立世界觀、角色與分集大綱',
    target: 'overview',
  },
  {
    step: '02',
    title: '劇本與分鏡',
    desc: '交由編劇與分鏡代理產出對白、運鏡與畫面提示詞',
    target: 'script',
  },
  {
    step: '03',
    title: '角色與美術',
    desc: '整理角色、場地、道具參考圖並串接 ComfyUI',
    target: 'bible',
  },
  {
    step: '04',
    title: '配音與成片',
    desc: '翻譯多語字幕、生成 AI 配音並輸出短劇影片',
    target: 'video',
  },
];

const VALID_MOTIONS = new Set<CameraMotion>([
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'static',
]);

function resolveCustomValue(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed === CUSTOM_OPTION_LABEL) return fallback;
  return trimmed;
}

export function NewProjectEntryView({
  projects,
  settings,
  onCreateProject,
  onOpenProject,
  onNavigate,
}: NewProjectEntryViewProps) {
  const [mode, setMode] = useState<EntryMode>('ai');
  const [error, setError] = useState('');

  // Shared 9 creation definitions
  const [premise, setPremise] = useState('');
  const [category, setCategory] = useState<string>('悬疑');
  const [style, setStyle] = useState<string>('写实电影');
  const [background, setBackground] = useState<string>(BACKGROUND_PRESETS[0]);
  const [audienceGender, setAudienceGender] = useState<string>('不限');
  const [audienceAge, setAudienceAge] = useState<string>('青年');
  const [tone, setTone] = useState<string>('爽');
  const [endingType, setEndingType] = useState<string>('HE 好结局');
  const [projectLanguage, setProjectLanguage] = useState<LanguageCode>(
    settings.defaultLanguage === 'en-US' ? 'en-US' : 'zh-TW'
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [episodeCount, setEpisodeCount] = useState(12);
  const [durationMode, setDurationMode] = useState<'auto' | 'custom'>('auto');
  const [durationMinutes, setDurationMinutes] = useState(2);
  const [generating, setGenerating] = useState(false);

  // Blank manual project fields
  const [blankTitle, setBlankTitle] = useState('');
  const [blankLogline, setBlankLogline] = useState('');
  const [blankTags, setBlankTags] = useState('');

  // Import raw script fields
  const [importTitle, setImportTitle] = useState('');
  const [rawScript, setRawScript] = useState('');
  const [parsing, setParsing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const recentProjects = projects
    .filter((p) => p.status !== 'archived')
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, 3);

  const displayCategory = resolveCustomValue(category, '未指定');
  const displayStyle = resolveCustomValue(style, '未指定');
  const displayAge = resolveCustomValue(audienceAge, '全龄');
  const displayTone = resolveCustomValue(tone, '未指定');
  const displayEnding = resolveCustomValue(endingType, 'HE 好结局');
  const displayLanguage = projectLanguage === 'en-US' ? 'English' : '中文';
  const durationSecValue = Math.max(15, Math.round(durationMinutes * 60));
  const durationDisplay =
    durationMode === 'auto' ? '模型决定' : `${durationMinutes} 分钟`;
  const totalEstimatedLabel =
    durationMode === 'auto'
      ? '由模型依题材规划'
      : `约 ${Math.round(episodeCount * durationMinutes * 10) / 10} 分钟`;

  const handleApplySpark = (spark: (typeof LOGLINE_SPARKS)[number]) => {
    setPremise(spark.text);
    setCategory(spark.category);
    setStyle(spark.style);
    setBackground(spark.background);
    setAudienceGender(spark.audienceGender);
    setAudienceAge(spark.audienceAge);
    setTone(spark.tone);
    setEndingType(spark.endingType);
    setError('');
  };

  const renderCoreDefinitionFields = (compact = false) => (
    <div className="space-y-4">
      <div
        className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
          compact ? 'lg:grid-cols-3' : 'lg:grid-cols-3'
        }`}
      >
        <PresetSelectWithCustom
          label="專案類型"
          options={PROJECT_CATEGORIES}
          value={category}
          onChange={setCategory}
          placeholder="輸入自定義專案類型…"
        />
        <PresetSelectWithCustom
          label="視覺風格"
          options={STYLE_PRESETS}
          value={style}
          onChange={setStyle}
          placeholder="輸入自定義視覺風格…"
        />
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600 dark:text-slate-400">時代與背景</label>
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
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600 dark:text-slate-400">受众性别</label>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
            {AUDIENCE_GENDER_OPTIONS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setAudienceGender(g)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  audienceGender === g
                    ? 'bg-[#E5A93B] text-[#111215]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <PresetSelectWithCustom
          label="受众年龄"
          options={AUDIENCE_AGE_OPTIONS}
          value={audienceAge}
          onChange={setAudienceAge}
          placeholder="輸入自定義年齡層…"
        />

        <PresetSelectWithCustom
          label="调性"
          options={TONE_PRESETS}
          value={tone}
          onChange={setTone}
          placeholder="輸入自定義调性…"
        />

        <PresetSelectWithCustom
          label="结局"
          options={ENDING_PRESETS}
          value={endingType}
          onChange={setEndingType}
          placeholder="輸入自定義结局…"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600 dark:text-slate-400">语言</label>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
            {CREATION_LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setProjectLanguage(opt.code)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  projectLanguage === opt.code
                    ? 'bg-[#E5A93B] text-[#111215]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600 dark:text-slate-400">集数</label>
          <input
            type="number"
            min={1}
            max={120}
            value={episodeCount}
            onChange={(e) =>
              setEpisodeCount(Math.min(120, Math.max(1, Number(e.target.value) || 1)))
            }
            className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600 dark:text-slate-400">每集时长（分钟）</label>
          <select
            value={durationMode}
            onChange={(e) => setDurationMode(e.target.value as 'auto' | 'custom')}
            className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
          >
            <option value="auto">模型决定</option>
            <option value="custom">自定义分钟数</option>
          </select>
          {durationMode === 'custom' && (
            <input
              type="number"
              min={0.5}
              max={30}
              step={0.5}
              value={durationMinutes}
              onChange={(e) =>
                setDurationMinutes(
                  Math.min(30, Math.max(0.5, Number(e.target.value) || 1))
                )
              }
              placeholder="分鐘數"
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
            />
          )}
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600 dark:text-slate-400">畫面比例</label>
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
      </div>
    </div>
  );

  const handleCreateFromAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!premise.trim() || generating) return;
    setGenerating(true);
    setError('');
    try {
      const resolvedCategory = resolveCustomValue(category, '都市');
      const resolvedStyle = resolveCustomValue(style, '写实电影');
      const resolvedAge = resolveCustomValue(audienceAge, '全龄');
      const resolvedTone = resolveCustomValue(tone, '爽');
      const resolvedEnding = resolveCustomValue(endingType, 'HE 好结局');

      const res = await postJson<{
        ok: boolean;
        data: {
          title: string;
          logline: string;
          synopsis: string;
          tone: string;
          worldBackground: string;
          visualStyle: string;
          recommendedEpisodeDurationMin?: number;
          recommendedEpisodeDurationSec?: number;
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
        category: resolvedCategory,
        style: resolvedStyle,
        background,
        audienceGender,
        audienceAge: resolvedAge,
        tone: resolvedTone,
        endingType: resolvedEnding,
        episodeCount,
        aspectRatio,
        episodeDurationMode: durationMode,
        episodeDurationMinutes: durationMode === 'custom' ? durationMinutes : undefined,
        episodeDurationSec: durationMode === 'custom' ? durationSecValue : undefined,
        language: displayLanguage,
        config: buildApiConfig(settings),
      });

      const d = res.data;
      const now = new Date().toISOString();
      const finalDurationSec =
        durationMode === 'auto'
          ? Math.max(
              30,
              Number(d.recommendedEpisodeDurationSec) ||
                Math.round((Number(d.recommendedEpisodeDurationMin) || 2) * 60)
            )
          : durationSecValue;

      const episodes: Episode[] = (d.episodeOutlines || []).map((ep, idx) => ({
        id: `ep_${Date.now()}_${idx + 1}`,
        episodeNumber: ep.episodeNumber || idx + 1,
        title: ep.title || `第 ${idx + 1} 集`,
        summary: ep.summary || '',
        hook: ep.hook || '',
        scriptMarkdown: '',
        shots: [],
        targetDurationSec: finalDurationSec,
        updatedAt: now,
      }));

      const snapshot = {
        title: d.title || '未命名短劇',
        logline: d.logline || premise.trim(),
        synopsis: d.synopsis || '',
        tone: d.tone || resolvedTone,
        visualStyle: d.visualStyle || resolvedStyle,
        worldBackground: d.worldBackground || background,
        audienceGender,
        audienceAge: resolvedAge,
        endingType: resolvedEnding,
        episodeCount,
        aspectRatio,
        episodeDurationSec: finalDurationSec,
        episodeDurationMode: durationMode,
        primaryLanguage: projectLanguage,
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
                  targetDurationSec: finalDurationSec,
                  updatedAt: now,
                },
              ],
      };

      const newProject: DramaProject = {
        ...snapshot,
        id: `proj_${Date.now()}`,
        status: 'active',
        category: resolvedCategory,
        tags: [resolvedCategory, resolvedTone, audienceGender].filter((t) => t && t !== '不限'),
        directorNotes: '',
        createdAt: now,
        updatedAt: now,
        versions: [
          buildVersion(snapshot, 'v1.0 一句話立項', `來源構想：${premise.trim().slice(0, 40)}`),
        ],
        chatHistory: [
          {
            id: `msg_${Date.now()}`,
            role: 'assistant',
            agentId: 'showrunner',
            agentName: '總編導協調代理',
            content:
              projectLanguage === 'en-US'
                ? `Blueprint ready for "${snapshot.title}" (${snapshot.characters.length} characters, ${snapshot.locations.length} locations, ${snapshot.episodes.length} episode outlines, ~${Math.round(finalDurationSec / 60 * 10) / 10} min/ep). Head to Script & Storyboard to draft Episode 1!`
                : `已完成《${snapshot.title}》的企劃藍圖，包含 ${snapshot.characters.length} 位角色、${snapshot.locations.length} 個場地與 ${snapshot.episodes.length} 集分集大綱（建議單集約 ${Math.round((finalDurationSec / 60) * 10) / 10} 分鐘）。你可以直接前往「劇本與分鏡」生成第一集完整劇本！`,
            createdAt: now,
          },
        ],
      };

      onCreateProject(newProject, 'overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成企劃失敗，請檢查 AI API 設定後重試');
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateBlank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blankTitle.trim()) return;
    const now = new Date().toISOString();
    const resolvedCategory = resolveCustomValue(category, '都市');
    const resolvedStyle = resolveCustomValue(style, '写实电影');
    const resolvedAge = resolveCustomValue(audienceAge, '全龄');
    const resolvedTone = resolveCustomValue(tone, '爽');
    const resolvedEnding = resolveCustomValue(endingType, 'HE 好结局');
    const tags = blankTags
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 6);

    const snapshot = {
      title: blankTitle.trim(),
      logline: blankLogline.trim() || '在此填寫專案的一句話核心概念與賣點。',
      synopsis: '',
      tone: resolvedTone,
      visualStyle: resolvedStyle,
      worldBackground: background,
      audienceGender,
      audienceAge: resolvedAge,
      endingType: resolvedEnding,
      episodeCount,
      aspectRatio,
      episodeDurationSec: durationMode === 'custom' ? durationSecValue : 120,
      episodeDurationMode: durationMode,
      primaryLanguage: projectLanguage,
      characters: [],
      locations: [],
      props: [],
      episodes: [
        {
          id: `ep_${Date.now()}_1`,
          episodeNumber: 1,
          title: '序幕',
          summary: '',
          hook: '',
          scriptMarkdown: '',
          shots: [],
          targetDurationSec: durationMode === 'custom' ? durationSecValue : 120,
          updatedAt: now,
        },
      ],
    };

    const proj: DramaProject = {
      ...snapshot,
      id: `proj_${Date.now()}`,
      status: 'draft',
      category: resolvedCategory,
      tags,
      directorNotes: '',
      createdAt: now,
      updatedAt: now,
      versions: [buildVersion(snapshot, 'v1.0 空白專案', '手動建立新創作專案')],
      chatHistory: [],
    };

    onCreateProject(proj, 'overview');
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = JSON.parse(await file.text()) as DramaProject;
      if (!parsed.title || !Array.isArray(parsed.episodes)) {
        throw new Error('JSON 格式不符，請確認是由劇影工坊匯出的專案包');
      }
      const hydrated: DramaProject = {
        ...parsed,
        id: `proj_imp_${Date.now()}`,
        status: parsed.status || 'active',
        category: parsed.category || '悬疑',
        tags: parsed.tags || [],
        updatedAt: new Date().toISOString(),
        versions: parsed.versions?.length
          ? parsed.versions
          : [buildVersion(parsed, 'v1.0 匯入專案', `自 ${file.name} 匯入`)],
        chatHistory: parsed.chatHistory || [],
      };
      onCreateProject(hydrated, 'overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : '匯入專案失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportRawScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawScript.trim() || parsing) return;
    setParsing(true);
    setError('');
    try {
      const resolvedCategory = resolveCustomValue(category, '都市');
      const resolvedStyle = resolveCustomValue(style, '写实电影');
      const resolvedAge = resolveCustomValue(audienceAge, '全龄');
      const resolvedTone = resolveCustomValue(tone, '爽');
      const resolvedEnding = resolveCustomValue(endingType, 'HE 好结局');

      const res = await postJson<{
        ok: boolean;
        data: { shots?: Array<Partial<ShotItem>> };
      }>('/api/ai/parse-script', {
        scriptText: rawScript.trim(),
        visualStyle: resolvedStyle,
        config: buildApiConfig(settings),
      });

      const now = new Date().toISOString();
      const shots: ShotItem[] = (res.data?.shots || []).map((s, idx) => ({
        id: `shot_${Date.now()}_${idx + 1}`,
        order: idx + 1,
        sceneHeading: s.sceneHeading || `場次 ${idx + 1}`,
        durationSec: Math.max(2, Number(s.durationSec) || 5),
        framing: s.framing || '中景',
        cameraMotion: VALID_MOTIONS.has(s.cameraMotion as CameraMotion)
          ? (s.cameraMotion as CameraMotion)
          : 'zoom-in',
        cameraNote: s.cameraNote || '',
        action: s.action || '',
        dialogue: s.dialogue || '',
        speaker: s.speaker || '',
        voiceStyle: s.voiceStyle || '',
        audioNote: s.audioNote || '',
        characterNames: Array.isArray(s.characterNames) ? s.characterNames : [],
        locationName: s.locationName || '',
        propNames: Array.isArray(s.propNames) ? s.propNames : [],
        visualPrompt: s.visualPrompt || '',
        negativePrompt: s.negativePrompt || 'lowres, blurry, watermark, text',
        status: 'draft',
      }));

      const title = importTitle.trim() || '匯入劇本專案';
      const fallbackDur = durationMode === 'custom' ? durationSecValue : 120;
      const snapshot = {
        title,
        logline: rawScript.trim().slice(0, 80),
        synopsis: '',
        tone: resolvedTone,
        visualStyle: resolvedStyle,
        worldBackground: background,
        audienceGender,
        audienceAge: resolvedAge,
        endingType: resolvedEnding,
        episodeCount,
        aspectRatio,
        episodeDurationSec: Math.max(
          30,
          shots.reduce((sum, s) => sum + s.durationSec, 0) || fallbackDur
        ),
        episodeDurationMode: durationMode,
        primaryLanguage: projectLanguage,
        characters: [],
        locations: [],
        props: [],
        episodes: [
          {
            id: `ep_${Date.now()}_1`,
            episodeNumber: 1,
            title: '第 1 集',
            summary: '由外部文字劇本自動拆解匯入',
            hook: '',
            scriptMarkdown: rawScript.trim(),
            shots,
            targetDurationSec: fallbackDur,
            updatedAt: now,
          },
        ],
      };

      const proj: DramaProject = {
        ...snapshot,
        id: `proj_${Date.now()}`,
        status: 'active',
        category: resolvedCategory,
        tags: ['劇本匯入'],
        directorNotes: '',
        createdAt: now,
        updatedAt: now,
        versions: [
          buildVersion(snapshot, 'v1.0 劇本拆解匯入', `自文字劇本解析出 ${shots.length} 個分鏡`),
        ],
        chatHistory: [],
      };

      onCreateProject(proj, 'script');
    } catch (err) {
      setError(err instanceof Error ? err.message : '拆解劇本失敗，請確認 API 設定後重試');
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="space-y-10">
      {/* Entry Hero Header */}
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium text-[#9A6700] dark:text-[#E5A93B]">劇影工坊 · 開始新的創作</p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance] lg:text-[34px]">
            建立新創作專案
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            定義專案類型、視覺風格、受眾、調性、結局、語言與時長；可由一句話讓 AI 生成完整企劃，或手動建立與匯入既有劇本。
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 dark:border-white/12 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:border-slate-400 dark:hover:border-white/25 hover:bg-slate-900/5 dark:hover:bg-white/5 whitespace-nowrap shrink-0 lg:self-auto"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>管理所有專案 ({projects.length})</span>
        </button>
      </section>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="建立專案方式"
        className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-white/8 pb-4"
      >
        {[
          { id: 'ai' as const, label: '01. 一句話 AI 企劃' },
          { id: 'blank' as const, label: '02. 空白手動建立' },
          { id: 'import' as const, label: '03. 匯入專案或劇本' },
        ].map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMode(tab.id);
                setError('');
              }}
              className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'bg-white dark:bg-[#12161D] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#1B212C] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Guided Entry Grid */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Active Creation Form */}
        <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6 lg:col-span-8 lg:p-8">
          {mode === 'ai' && (
            <form onSubmit={handleCreateFromAI} className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">從一句話展開短劇藍圖</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  寫下核心衝突或腦洞，搭配下方 9 項作品定義，AI 將自動建立劇名、角色聖經、場景道具提示詞與分集大綱。
                </p>
              </div>

              <div>
                <label
                  htmlFor="entry-premise"
                  className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  一句話故事構想
                </label>
                <textarea
                  id="entry-premise"
                  rows={3}
                  value={premise}
                  onChange={(e) => setPremise(e.target.value)}
                  placeholder="例如：深夜台北巷弄裡的茶館只接待失眠者，直到一名鐘錶師帶著倒走的黃銅懷錶找上門……"
                  className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                />
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                  <span className="text-slate-500">快速帶入靈感：</span>
                  {LOGLINE_SPARKS.map((spark) => (
                    <button
                      key={spark.label}
                      type="button"
                      onClick={() => handleApplySpark(spark)}
                      className="text-slate-700 dark:text-slate-300 underline decoration-slate-400/60 dark:decoration-white/20 underline-offset-4 transition-colors hover:text-[#9A6700] dark:hover:text-[#E5A93B] hover:decoration-[#E5A93B]"
                    >
                      {spark.label}
                    </button>
                  ))}
                </div>
              </div>

              {renderCoreDefinitionFields()}

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-white/8 pt-5">
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="text-xs text-slate-600 dark:text-slate-400 underline decoration-slate-400/50 dark:decoration-white/15 underline-offset-4 transition-colors hover:text-slate-900 dark:hover:text-slate-200"
                >
                  目前引擎：{settings.provider} · {settings.model}
                </button>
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
                      <span>生成企劃並進入工作區</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {mode === 'blank' && (
            <form onSubmit={handleCreateBlank} className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">手動建立空白專案</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  先設定劇名與作品定義，進入工作區後再自由編寫或隨時呼叫 AI 代理協作。
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    專案劇名
                  </label>
                  <input
                    required
                    value={blankTitle}
                    onChange={(e) => setBlankTitle(e.target.value)}
                    placeholder="例如：雨停前的第七通電話"
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">標籤（逗號分隔，選填）</label>
                  <input
                    value={blankTags}
                    onChange={(e) => setBlankTags(e.target.value)}
                    placeholder="霸道总裁, 甜宠, 直式"
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">一句話核心概念（選填）</label>
                <textarea
                  rows={2}
                  value={blankLogline}
                  onChange={(e) => setBlankLogline(e.target.value)}
                  placeholder="簡短記錄主角困境與核心轉折…"
                  className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                />
              </div>

              {renderCoreDefinitionFields(true)}

              <div className="flex items-center justify-end border-t border-slate-200 dark:border-white/8 pt-5">
                <button
                  type="submit"
                  disabled={!blankTitle.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>建立並進入工作區</span>
                </button>
              </div>
            </form>
          )}

          {mode === 'import' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">匯入專案包或文字劇本</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  可直接載入先前匯出的 JSON 專案檔，或貼上既有文字劇本由 AI 自動拆解為第一集分鏡。
                </p>
              </div>

              <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 dark:border-white/8 pb-6 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">匯入劇影工坊 JSON 專案包</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">完整保留分集、分鏡、角色聖經與歷史版本紀錄。</p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleImportJsonFile}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-white/15 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 transition-colors hover:border-[#E5A93B]/60 hover:text-[#784F00] dark:hover:text-[#FCE7B2] whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>選擇 JSON 檔案</span>
                </button>
              </div>

              <form onSubmit={handleImportRawScript} className="space-y-5">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">新專案劇名</label>
                  <input
                    value={importTitle}
                    onChange={(e) => setImportTitle(e.target.value)}
                    placeholder="例如：午夜捷運末班車"
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>

                {renderCoreDefinitionFields(true)}

                <div>
                  <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">貼上文字劇本</label>
                  <textarea
                    rows={5}
                    value={rawScript}
                    onChange={(e) => setRawScript(e.target.value)}
                    placeholder={'場次 1：內景・便利商店・夜\n△ 玻璃門發出迎賓鈴聲，林深握著濕透的信封走進來。\n林深（壓低聲音）：這封信，是十年後的你寄來的。'}
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="submit"
                    disabled={parsing || !rawScript.trim()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#E5A93B] px-5 py-2.5 text-sm font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    {parsing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>正在拆解分鏡…</span>
                      </>
                    ) : (
                      <>
                        <FileText className="h-4 w-4" />
                        <span>解析劇本並建立專案</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Right: Cinema Visual Guide & Live Spec Preview */}
        <aside className="relative flex min-h-[380px] flex-col justify-end overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] lg:col-span-4">
          <MediaThumb
            src="/src/assets/images/drama_hero_teahouse_1798595299433.jpg"
            alt="劇影工坊創作參考劇照"
            kind="location"
            className="absolute inset-0 h-full w-full"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-[#0B0D10]/85 to-[#0B0D10]/25" />
          <div className="relative z-10 space-y-5 p-6">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#E5A93B]">目前專案規格預覽</p>
              <h3 className="text-xl font-semibold text-white">{displayCategory}</h3>
              <p className="text-xs leading-relaxed text-slate-300">
                {displayStyle} · {displayLanguage} · {aspectRatio}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/15 pt-4 text-xs">
              <div>
                <dt className="text-slate-400">受众性别 / 年龄</dt>
                <dd className="mt-0.5 font-medium text-slate-100">
                  {audienceGender} · {displayAge}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">调性 / 结局</dt>
                <dd className="mt-0.5 font-medium text-slate-100">
                  {displayTone} · {displayEnding}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">集数</dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {episodeCount} 集
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">每集时长</dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                  {durationDisplay}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs">
              <span className="text-slate-400">预估总时长</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {totalEstimatedLabel}
              </span>
            </div>
          </div>
        </aside>
      </section>

      {/* 4-Step Guided Studio Workflow */}
      <section className="space-y-4 border-t border-slate-200 dark:border-white/8 pt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">從靈感到成片的製作流程</h2>
          <span className="text-xs text-slate-500">所有進度自動儲存於瀏覽器本機空間</span>
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="group space-y-1.5 border-t border-slate-300/80 dark:border-white/10 pt-4 text-left transition-colors hover:border-[#E5A93B]/60"
            >
              <div className="font-mono text-xs text-[#9A6700] dark:text-[#E5A93B] tabular-nums">{item.step}</div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 group-hover:text-[#9A6700] dark:text-slate-100 dark:group-hover:text-[#FCE7B2]">
                  {item.title}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-[#E5A93B]" />
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">{item.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Continue Recent Projects */}
      {recentProjects.length > 0 && (
        <section className="space-y-4 border-t border-slate-200 dark:border-white/8 pt-8">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">繼續製作既有專案</h2>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-1 text-xs text-[#9A6700] dark:text-[#E5A93B] hover:underline whitespace-nowrap shrink-0"
            >
              <span>查看全部 ({projects.length})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {recentProjects.map((proj) => {
              const shotCount = proj.episodes.reduce((s, ep) => s + ep.shots.length, 0);
              const cover =
                proj.coverImageUrl ||
                proj.locations.find((l) => l.referenceImageUrl)?.referenceImageUrl ||
                proj.characters.find((c) => c.referenceImageUrl)?.referenceImageUrl;
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => onOpenProject(proj.id, 'overview')}
                  className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] text-left transition-colors hover:border-[#E5A93B]/45"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden">
                    {cover ? (
                      <MediaThumb
                        src={cover}
                        alt={proj.title}
                        kind="location"
                        className="h-full w-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-end bg-gradient-to-br from-[#19202B] via-[#12161D] to-[#0B0D10] p-4">
                        <span className="text-sm font-semibold text-white">{proj.title}</span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D10]/80 via-transparent to-transparent" />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div className="space-y-1">
                      <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-[#9A6700] dark:text-slate-100 dark:group-hover:text-[#FCE7B2]">
                        {proj.title}
                      </h3>
                      <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{proj.logline}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between pt-2 font-mono text-[11px] text-slate-500 tabular-nums">
                      <span>
                        {proj.aspectRatio} · {proj.episodes.length} 集 · {shotCount} 鏡
                      </span>
                      <span className="font-sans text-xs font-medium text-[#9A6700] dark:text-[#E5A93B]">開啟</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
