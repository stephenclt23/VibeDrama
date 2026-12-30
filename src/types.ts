export type AspectRatio = '9:16' | '16:9' | '1:1';

export type ProjectStatus = 'draft' | 'active' | 'finalized' | 'archived';

export const PROJECT_STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: 'active', label: '製作中' },
  { value: 'draft', label: '企劃草稿' },
  { value: 'finalized', label: '已定稿' },
  { value: 'archived', label: '已封存' },
];

export const CUSTOM_OPTION_LABEL = '自定义';

export const PROJECT_CATEGORIES = [
  '霸道总裁',
  '甜宠',
  '复仇',
  '穿越',
  '重生',
  '悬疑',
  '宫斗',
  '都市',
  '玄幻',
  '末日',
  '校园',
  '职场',
  '古装言情',
  '自定义',
] as const;

export const AUDIENCE_GENDER_OPTIONS = ['不限', '女性', '男性'] as const;

export const AUDIENCE_AGE_OPTIONS = [
  '全龄',
  '幼儿',
  '儿童',
  '少年',
  '青年',
  '中年',
  '老年',
  '自定义',
] as const;

export const TONE_PRESETS = [
  '甜',
  '虐',
  '甜虐',
  '爽',
  '燃',
  '搞笑',
  '暗黑',
  '温情',
  '自定义',
] as const;

export const ENDING_PRESETS = [
  'HE 好结局',
  'BE 坏结局',
  'OE 开放结局',
  '自定义',
] as const;

export const CREATION_LANGUAGE_OPTIONS: Array<{ code: LanguageCode; label: string }> = [
  { code: 'zh-TW', label: '中文' },
  { code: 'en-US', label: 'English' },
];

export type CameraMotion = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'static';

export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type LanguageCode = 'zh-TW' | 'zh-CN' | 'en-US' | 'ja-JP' | 'ko-KR' | 'th-TH' | 'vi-VN';

export const LANGUAGE_OPTIONS: Array<{ code: LanguageCode; label: string; native: string }> = [
  { code: 'zh-TW', label: '繁體中文', native: '繁體中文' },
  { code: 'zh-CN', label: '簡體中文', native: '简体中文' },
  { code: 'en-US', label: '英文', native: 'English' },
  { code: 'ja-JP', label: '日文', native: '日本語' },
  { code: 'ko-KR', label: '韓文', native: '한국어' },
  { code: 'th-TH', label: '泰文', native: 'ภาษาไทย' },
  { code: 'vi-VN', label: '越南文', native: 'Tiếng Việt' },
];

export const VOICE_OPTIONS: Array<{ id: VoiceName; label: string; desc: string }> = [
  { id: 'Kore', label: 'Kore', desc: '溫潤知性女聲' },
  { id: 'Zephyr', label: 'Zephyr', desc: '清冷敘事女聲' },
  { id: 'Charon', label: 'Charon', desc: '沉穩磁性男聲' },
  { id: 'Fenrir', label: 'Fenrir', desc: '張力戲劇男聲' },
  { id: 'Puck', label: 'Puck', desc: '靈動青年男聲' },
];

export const STYLE_PRESETS = [
  '日系赛璐璐',
  '日系半厚涂',
  '新海诚',
  '吉卜力',
  '韩漫',
  '韩系唯美',
  '国风水墨',
  '新国风',
  '古风工笔',
  '国潮',
  '3D国漫',
  '半写实厚涂',
  '游戏原画',
  '写实电影',
  '真人写实',
  '复古胶片',
  '赛博朋克',
  '蒸汽朋克',
  '废土',
  '美式卡通',
  '美漫',
  '皮克斯',
  '3D 动画',
  '三渲二',
  '扁平插画',
  'Q版',
  '盲盒潮玩',
  '黏土定格',
  '水彩绘本',
  '像素',
  '黑白漫画',
  '浮世绘',
  '剪纸',
  '低多边形',
  '暗黑哥特',
  '自定义',
] as const;

export const BACKGROUND_PRESETS = [
  '當代台北都會雨夜',
  '架空古代京城王朝',
  '2045 近未來亞洲港都',
  '現代豪門商戰集團',
  '昭和復古喫茶街區',
  '校園青春與奇幻社團',
  '自定义',
] as const;

export interface AIProviderSettings {
  provider: 'gemini' | 'openai-compatible' | 'ollama';
  baseUrl: string;
  model: string;
  ttsModel: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  defaultLanguage: LanguageCode;
  timeoutMs: number;
  customHeadersJson: string;
  comfyServerUrl: string;
  activeImageWorkflowId: string;
  activeVideoWorkflowId: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  age: string;
  appearance: string;
  outfit: string;
  personality: string;
  voicePersona: string;
  suggestedVoice: VoiceName;
  visualPrompt: string;
  negativePrompt: string;
  referenceImageUrl?: string;
}

export interface LocationProfile {
  id: string;
  name: string;
  timeOfDay: string;
  mood: string;
  description: string;
  visualPrompt: string;
  negativePrompt: string;
  referenceImageUrl?: string;
}

export interface PropProfile {
  id: string;
  name: string;
  significance: string;
  material: string;
  visualPrompt: string;
  negativePrompt: string;
  referenceImageUrl?: string;
}

export interface ShotItem {
  id: string;
  order: number;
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
  imageUrl?: string;
  videoUrl?: string;
  audioByLang?: Partial<Record<LanguageCode, string>>; // Asset ID or data URL
  translations?: Partial<Record<LanguageCode, { text: string; voiceStyle?: string }>>;
  status: 'draft' | 'ready' | 'rendering' | 'done';
}

export interface Episode {
  id: string;
  episodeNumber: number;
  title: string;
  summary: string;
  hook: string;
  scriptMarkdown: string;
  shots: ShotItem[];
  targetDurationSec: number;
  updatedAt: string;
}

export type AssetKind = 'character' | 'location' | 'prop' | 'audio' | 'video';

export interface MediaAsset {
  id: string;
  projectId: string;
  kind: AssetKind;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string; // stored inside IndexedDB blob/string
  tags: string[];
  linkedEntityId?: string; // characterId / shotId
  language?: LanguageCode;
  durationSec?: number;
  source: 'seed' | 'upload' | 'tts' | 'comfyui' | 'composer';
  createdAt: string;
}

export interface ProjectVersion {
  id: string;
  label: string;
  branch: string;
  note: string;
  createdAt: string;
  snapshot: DramaSnapshot;
  stats: {
    episodes: number;
    shots: number;
    characters: number;
    locations: number;
    props: number;
    translatedTracks: number;
  };
}

export interface DramaSnapshot {
  title: string;
  logline: string;
  synopsis: string;
  tone: string;
  visualStyle: string;
  worldBackground: string;
  audienceGender?: string;
  audienceAge?: string;
  endingType?: string;
  episodeCount: number;
  aspectRatio: AspectRatio;
  episodeDurationSec: number;
  episodeDurationMode?: 'auto' | 'custom';
  primaryLanguage: LanguageCode;
  characters: CharacterProfile[];
  locations: LocationProfile[];
  props: PropProfile[];
  episodes: Episode[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  agentId?: StudioAgentId;
  agentName?: string;
  createdAt: string;
}

export interface DramaProject extends DramaSnapshot {
  id: string;
  coverImageUrl?: string;
  status?: ProjectStatus;
  category?: string;
  tags?: string[];
  directorNotes?: string;
  createdAt: string;
  updatedAt: string;
  versions: ProjectVersion[];
  chatHistory: ChatMessage[];
}

export type ComfyParamType = 'text' | 'textarea' | 'number' | 'seed' | 'image' | 'select';

export type ComfyBindingKey =
  | 'none'
  | 'prompt'
  | 'negative_prompt'
  | 'seed'
  | 'width'
  | 'height'
  | 'steps'
  | 'cfg'
  | 'character_ref'
  | 'filename_prefix';

export interface ComfyWorkflowParam {
  id: string;
  label: string;
  nodeId: string;
  inputKey: string;
  type: ComfyParamType;
  binding: ComfyBindingKey;
  defaultValue: string | number;
  options?: string[];
  description?: string;
}

export interface ComfyWorkflowDefinition {
  id: string;
  name: string;
  purpose: 'character' | 'scene' | 'prop' | 'video';
  description: string;
  workflowJson: Record<string, { class_type?: string; inputs?: Record<string, unknown>; _meta?: { title?: string } }>;
  params: ComfyWorkflowParam[];
  updatedAt: string;
}

export type BatchStepKey =
  | 'script'
  | 'biblePrompts'
  | 'subtitles'
  | 'tts'
  | 'comfyImages';

export interface BatchJobItem {
  id: string;
  episodeId: string;
  episodeNumber: number;
  episodeTitle: string;
  step: BatchStepKey;
  stepLabel: string;
  status: 'pending' | 'running' | 'awaiting_review' | 'completed' | 'failed' | 'skipped';
  message?: string;
  updatedAt: string;
}

export type StudioView =
  | 'new'
  | 'projects'
  | 'overview'
  | 'script'
  | 'bible'
  | 'video'
  | 'dubbing'
  | 'assets'
  | 'batch'
  | 'comfyui'
  | 'agents'
  | 'versions'
  | 'transfer'
  | 'settings';

export type StudioAgentId =
  | 'showrunner'
  | 'scriptwriter'
  | 'storyboarder'
  | 'art_director'
  | 'localization'
  | 'continuity_qc';

export interface StudioAgentSpec {
  id: StudioAgentId;
  name: string;
  englishName: string;
  roleTitle: string;
  summary: string;
  defaultModel: 'gemini-helium' | 'gemini-3.5-flash-lite';
  responsibilities: string[];
  handoffTargets: StudioAgentId[];
  defaultSystemInstruction: string;
  sampleTask: string;
}

export interface AgentOverrideConfig {
  enabled: boolean;
  model?: string;
  systemInstruction?: string;
}

export type AgentOverridesMap = Partial<Record<StudioAgentId, AgentOverrideConfig>>;

export interface AgentExecutionStep {
  agentId: StudioAgentId;
  agentName: string;
  task: string;
  model: string;
  output: string;
  durationMs: number;
}

export interface AgentOrchestrationTrace {
  id: string;
  goal: string;
  mode: 'auto' | 'manual';
  rationale: string;
  planSteps: Array<{ agentId: StudioAgentId; task: string }>;
  executedSteps: AgentExecutionStep[];
  createdAt: string;
}
