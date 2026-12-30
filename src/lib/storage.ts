import type {
  AgentOverridesMap,
  AIProviderSettings,
  ComfyWorkflowDefinition,
  DramaProject,
  MediaAsset,
} from '../types';

const DB_NAME = 'cinedraft_studio_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_ASSETS = 'assets';
const STORE_WORKFLOWS = 'workflows';
const SETTINGS_KEY = 'cinedraft_ai_settings_v1';
const AGENT_OVERRIDES_KEY = 'cinedraft_agent_overrides_v1';
const THEME_KEY = 'cinedraft_theme_v1';

export type ThemeMode = 'dark' | 'light';

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: ThemeMode): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.style.colorScheme = theme;
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
  applyTheme(theme);
}

export const DEFAULT_AI_SETTINGS: AIProviderSettings = {
  provider: 'gemini',
  baseUrl: '',
  model: 'gemini-helium',
  ttsModel: 'gemini-3.8-flash-lite-tts',
  defaultLanguage: 'zh-TW',
  timeoutMs: 120000,
  customHeadersJson: '{}',
  comfyServerUrl: 'http://127.0.0.1:8188',
  activeImageWorkflowId: 'wf_default_sdxl',
  activeVideoWorkflowId: 'wf_default_i2v',
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        const store = db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
        store.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_WORKFLOWS)) {
        db.createObjectStore(STORE_WORKFLOWS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putItem<T>(storeName: string, item: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteItem(storeName: string, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllProjects(): Promise<DramaProject[]> {
  try {
    const items = await getAllFromStore<DramaProject>(STORE_PROJECTS);
    return items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    return [];
  }
}

export async function saveProject(project: DramaProject): Promise<void> {
  await putItem(STORE_PROJECTS, project);
}

export async function removeProject(id: string): Promise<void> {
  await deleteItem(STORE_PROJECTS, id);
}

export async function loadAllAssets(): Promise<MediaAsset[]> {
  try {
    const all = await getAllFromStore<MediaAsset>(STORE_ASSETS);
    return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function loadProjectAssets(projectId: string): Promise<MediaAsset[]> {
  try {
    const all = await getAllFromStore<MediaAsset>(STORE_ASSETS);
    return all
      .filter((a) => a.projectId === projectId)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function saveAsset(asset: MediaAsset): Promise<void> {
  await putItem(STORE_ASSETS, asset);
}

export async function removeAsset(id: string): Promise<void> {
  await deleteItem(STORE_ASSETS, id);
}

export async function loadWorkflows(): Promise<ComfyWorkflowDefinition[]> {
  try {
    return await getAllFromStore<ComfyWorkflowDefinition>(STORE_WORKFLOWS);
  } catch {
    return [];
  }
}

export async function saveWorkflow(wf: ComfyWorkflowDefinition): Promise<void> {
  await putItem(STORE_WORKFLOWS, wf);
}

export async function removeWorkflow(id: string): Promise<void> {
  await deleteItem(STORE_WORKFLOWS, id);
}

export function loadAISettings(): AIProviderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AIProviderSettings>;
    return { ...DEFAULT_AI_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAISettings(settings: AIProviderSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadAgentOverrides(): AgentOverridesMap {
  try {
    const raw = localStorage.getItem(AGENT_OVERRIDES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as AgentOverridesMap;
  } catch {
    return {};
  }
}

export function saveAgentOverrides(overrides: AgentOverridesMap): void {
  localStorage.setItem(AGENT_OVERRIDES_KEY, JSON.stringify(overrides));
}

export function estimateBytes(items: MediaAsset[]): number {
  return items.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
}
