import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  ChevronDown,
  Clapperboard,
  Cpu,
  FileText,
  Film,
  FolderKanban,
  FolderOpen,
  GitBranch,
  Layers,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  PlusCircle,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type {
  AgentOverridesMap,
  AIProviderSettings,
  ChatMessage,
  ComfyWorkflowDefinition,
  DramaProject,
  MediaAsset,
  ProjectVersion,
  StudioView,
} from './types';
import {
  loadAgentOverrides,
  loadAISettings,
  loadAllAssets,
  loadAllProjects,
  loadTheme,
  loadWorkflows,
  removeAsset,
  removeProject,
  removeWorkflow,
  saveAgentOverrides,
  saveAISettings,
  saveAsset,
  saveProject,
  saveTheme,
  saveWorkflow,
  type ThemeMode,
} from './lib/storage';
import {
  buildVersion,
  DEFAULT_COMFY_WORKFLOWS,
  duplicateProject,
  INITIAL_ASSETS,
  INITIAL_PROJECT,
  INITIAL_PROJECTS,
} from './lib/seed';
import { NewProjectEntryView } from './components/NewProjectEntryView';
import { ProjectsHubView } from './components/ProjectsHubView';
import { OverviewView } from './components/OverviewView';
import { ScriptStoryboardView } from './components/ScriptStoryboardView';
import { BibleView } from './components/BibleView';
import { DubbingView, VideoStudioView } from './components/VideoDubbingViews';
import { AssetsView } from './components/AssetsView';
import { BatchView } from './components/BatchView';
import { ComfyUIView } from './components/ComfyUIView';
import { AgentsView } from './components/AgentsView';
import {
  SettingsView,
  TransferView,
  VersionsView,
} from './components/VersionsTransferSettingsViews';
import { ChatDrawer } from './components/ChatDrawer';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: StudioView; label: string; Icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: '目前專案',
    items: [
      { id: 'overview', label: '企劃與立項', Icon: Clapperboard },
      { id: 'script', label: '劇本與分鏡', Icon: FileText },
      { id: 'bible', label: '角色場地道具', Icon: Users },
      { id: 'video', label: '短劇影片合成', Icon: Film },
      { id: 'dubbing', label: '多語字幕配音', Icon: Mic },
      { id: 'batch', label: '半自動量產', Icon: Layers },
      { id: 'assets', label: '資產管理', Icon: FolderOpen },
      { id: 'versions', label: '版本控制', Icon: GitBranch },
      { id: 'transfer', label: '劇本匯出入', Icon: ArrowLeftRight },
    ],
  },
  {
    title: '工作室共用',
    items: [
      { id: 'new', label: '建立新創作專案', Icon: PlusCircle },
      { id: 'projects', label: '所有專案', Icon: FolderKanban },
      { id: 'agents', label: 'AI 代理團隊', Icon: Bot },
      { id: 'comfyui', label: 'ComfyUI 工作流', Icon: Cpu },
      { id: 'settings', label: 'AI API 設定', Icon: Settings },
    ],
  },
];

const VIEW_LABELS: Record<StudioView, string> = {
  new: '建立新創作專案',
  projects: '所有專案',
  overview: '企劃與立項',
  script: '劇本與分鏡',
  bible: '角色場地道具',
  video: '短劇影片合成',
  dubbing: '多語字幕配音',
  batch: '半自動量產',
  assets: '資產管理',
  comfyui: 'ComfyUI 工作流',
  agents: 'AI 代理團隊',
  versions: '版本控制',
  transfer: '劇本匯出入',
  settings: 'AI API 設定',
};

const STUDIO_WIDE_VIEWS = new Set<StudioView>(['new', 'projects', 'agents', 'comfyui', 'settings']);

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [projects, setProjects] = useState<DramaProject[]>(INITIAL_PROJECTS);
  const [activeProjectId, setActiveProjectId] = useState<string>(INITIAL_PROJECT.id);
  const [activeEpisodeId, setActiveEpisodeId] = useState<string>(INITIAL_PROJECT.episodes[0].id);
  const [allAssets, setAllAssets] = useState<MediaAsset[]>(INITIAL_ASSETS);
  const [workflows, setWorkflows] = useState<ComfyWorkflowDefinition[]>(DEFAULT_COMFY_WORKFLOWS);
  const [settings, setSettings] = useState<AIProviderSettings>(() => loadAISettings());
  const [agentOverrides, setAgentOverrides] = useState<AgentOverridesMap>(() =>
    loadAgentOverrides()
  );
  const [activeView, setActiveView] = useState<StudioView>('new');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [chatOpen, setChatOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [customAiTokenSource, setCustomAiTokenSource] = useState<'runtime' | 'env' | 'none'>('none');
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<DramaProject | null>(null);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0] || INITIAL_PROJECT;
  const activeEpisode =
    activeProject.episodes.find((ep) => ep.id === activeEpisodeId) || activeProject.episodes[0];
  const projectAssets = allAssets.filter((a) => a.projectId === activeProject.id);

  // Flush any pending debounced project save immediately
  const flushPendingSave = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingSaveRef.current) {
      const toSave = pendingSaveRef.current;
      pendingSaveRef.current = null;
      saveProject(toSave).catch(() => {});
    }
  };

  // Initial load from IndexedDB + server health check
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [storedProjects, storedWorkflows, storedAssets] = await Promise.all([
        loadAllProjects(),
        loadWorkflows(),
        loadAllAssets(),
      ]);

      let nextProjects = storedProjects;
      if (nextProjects.length === 0) {
        nextProjects = INITIAL_PROJECTS;
        for (const proj of INITIAL_PROJECTS) {
          await saveProject(proj);
        }
        for (const asset of INITIAL_ASSETS) {
          await saveAsset(asset);
        }
      }

      let nextWorkflows = storedWorkflows;
      if (nextWorkflows.length === 0) {
        nextWorkflows = DEFAULT_COMFY_WORKFLOWS;
        for (const wf of DEFAULT_COMFY_WORKFLOWS) {
          await saveWorkflow(wf);
        }
      }

      const nextAssets = storedAssets.length > 0 ? storedAssets : INITIAL_ASSETS;
      const firstProj = nextProjects[0];

      if (!mounted) return;
      setProjects(nextProjects);
      setActiveProjectId(firstProj.id);
      setActiveEpisodeId(firstProj.episodes[0]?.id || '');
      setAllAssets(nextAssets);
      setWorkflows(nextWorkflows);
      setHydrated(true);
    })();

    fetch('/api/health')
      .then((r) => r.json())
      .then(
        (d: {
          geminiConfigured?: boolean;
          customAiTokenConfigured?: boolean;
          customAiTokenSource?: 'runtime' | 'env' | 'none';
        }) => {
          if (!mounted) return;
          if (typeof d.geminiConfigured === 'boolean') {
            setGeminiConfigured(d.geminiConfigured);
          }
          if (
            d.customAiTokenSource === 'runtime' ||
            d.customAiTokenSource === 'env' ||
            d.customAiTokenSource === 'none'
          ) {
            setCustomAiTokenSource(d.customAiTokenSource);
          } else if (typeof d.customAiTokenConfigured === 'boolean') {
            setCustomAiTokenSource(d.customAiTokenConfigured ? 'env' : 'none');
          }
        }
      )
      .catch(() => {});

    return () => {
      mounted = false;
      flushPendingSave();
    };
  }, []);

  // Persist active project debounced
  const scheduleProjectSave = (proj: DramaProject) => {
    pendingSaveRef.current = proj;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const toSave = pendingSaveRef.current;
      pendingSaveRef.current = null;
      if (toSave) saveProject(toSave).catch(() => {});
    }, 300);
  };

  const handleOpenProject = (id: string, targetView?: StudioView) => {
    flushPendingSave();
    const found = projects.find((p) => p.id === id);
    if (!found) return;
    setActiveProjectId(id);
    setActiveEpisodeId(found.episodes[0]?.id || '');
    setSwitcherOpen(false);
    setMobileMenuOpen(false);
    if (targetView) setActiveView(targetView);
  };

  const handleUpdateProject = (updater: (prev: DramaProject) => DramaProject) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== activeProject.id) return p;
        const updated = updater(p);
        scheduleProjectSave(updated);
        return updated;
      })
    );
  };

  const handleCreateSnapshot = (label: string, note: string, branch = 'main') => {
    handleUpdateProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      versions: [buildVersion(prev, label, note, branch), ...prev.versions].slice(0, 40),
    }));
  };

  const handleRestoreVersion = (version: ProjectVersion) => {
    handleUpdateProject((prev) => {
      const backup = buildVersion(prev, '還原前自動備份', `還原至「${version.label}」前建立`);
      const restoredSnap = JSON.parse(JSON.stringify(version.snapshot)) as typeof version.snapshot;
      return {
        ...prev,
        ...restoredSnap,
        updatedAt: new Date().toISOString(),
        versions: [backup, ...prev.versions].slice(0, 40),
      };
    });
    if (version.snapshot.episodes[0]?.id) {
      setActiveEpisodeId(version.snapshot.episodes[0].id);
    }
  };

  const handleCreateProject = (newProj: DramaProject, targetView?: StudioView) => {
    flushPendingSave();
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setActiveEpisodeId(newProj.episodes[0]?.id || '');
    saveProject(newProj).catch(() => {});
    if (targetView) setActiveView(targetView);
  };

  const handleDuplicateProject = (id: string) => {
    flushPendingSave();
    const source = projects.find((p) => p.id === id);
    if (!source) return;
    const copy = duplicateProject(source);
    setProjects((prev) => [copy, ...prev]);
    saveProject(copy).catch(() => {});
  };

  const handleToggleArchive = (id: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextStatus = p.status === 'archived' ? 'active' : 'archived';
        const updated: DramaProject = {
          ...p,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
        saveProject(updated).catch(() => {});
        return updated;
      })
    );
  };

  const handleDeleteProject = async (id: string) => {
    if (projects.length <= 1) return;
    flushPendingSave();
    await removeProject(id).catch(() => {});
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    if (activeProjectId === id) {
      setActiveProjectId(remaining[0].id);
      setActiveEpisodeId(remaining[0].episodes[0]?.id || '');
    }
  };

  const handleUpdateSettings = (patch: Partial<AIProviderSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAISettings(next);
      return next;
    });
  };

  const handleUpdateAgentOverrides = (next: AgentOverridesMap) => {
    setAgentOverrides(next);
    saveAgentOverrides(next);
  };

  const handleSetTheme = (next: ThemeMode) => {
    setTheme(next);
    saveTheme(next);
  };

  const handleAddAsset = async (asset: MediaAsset) => {
    await saveAsset(asset);
    setAllAssets((prev) => [asset, ...prev.filter((a) => a.id !== asset.id)]);
  };

  const handleDeleteAsset = async (id: string) => {
    await removeAsset(id);
    setAllAssets((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSaveWorkflow = async (wf: ComfyWorkflowDefinition) => {
    await saveWorkflow(wf);
    setWorkflows((prev) => {
      const exists = prev.some((x) => x.id === wf.id);
      return exists ? prev.map((x) => (x.id === wf.id ? wf : x)) : [wf, ...prev];
    });
  };

  const handleDeleteWorkflow = async (id: string) => {
    await removeWorkflow(id);
    setWorkflows((prev) => prev.filter((x) => x.id !== id));
  };

  const handleUpdateChat = (messages: ChatMessage[]) => {
    handleUpdateProject((prev) => ({
      ...prev,
      chatHistory: messages,
      updatedAt: new Date().toISOString(),
    }));
  };

  const navigate = (view: StudioView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    setSwitcherOpen(false);
  };

  const isStudioWide = STUDIO_WIDE_VIEWS.has(activeView);

  const renderProjectSwitcher = () => (
    <div className="relative px-3 pt-3">
      <button
        type="button"
        onClick={() => setSwitcherOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F1F3F6] dark:bg-[#141922] px-3 py-2 text-left transition-colors hover:border-[#E5A93B]/45"
      >
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
            {activeProject.title}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-400 tabular-nums">
            {activeProject.aspectRatio} · {activeProject.episodes.length} 集
          </div>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-400 transition-transform ${
            switcherOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {switcherOpen && (
        <div className="absolute left-3 right-3 top-full z-40 mt-1.5 overflow-hidden rounded-lg border border-slate-300 dark:border-white/12 bg-[#F1F3F6] dark:bg-[#141922] shadow-xl">
          <div className="max-h-56 divide-y divide-slate-200 dark:divide-white/6 overflow-y-auto">
            {projects
              .filter((p) => p.status !== 'archived' || p.id === activeProject.id)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    handleOpenProject(
                      p.id,
                      activeView === 'projects' || activeView === 'new' ? 'overview' : activeView
                    )
                  }
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 ${
                    p.id === activeProject.id ? 'bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10 text-[#784F00] dark:text-[#FCE7B2]' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="truncate">{p.title}</span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
                    {p.aspectRatio}
                  </span>
                </button>
              ))}
          </div>
          <button
            type="button"
            onClick={() => navigate('projects')}
            className="flex w-full items-center justify-center border-t border-slate-200 dark:border-white/8 bg-[#ECEEF2] dark:bg-[#0E1117] px-3 py-2 text-xs text-[#9A6700] dark:text-[#E5A93B] hover:bg-slate-900/6 dark:hover:bg-white/6"
          >
            管理全部專案 ({projects.length})
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F5F7] text-slate-900 dark:bg-[#0B0D10] dark:text-[#ECEFF4]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-slate-200 dark:border-white/8 bg-[#ECEEF2] dark:bg-[#0E1117] lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 dark:border-white/8 px-5">
          <button
            type="button"
            onClick={() => navigate('new')}
            className="text-left text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            劇影工坊
          </button>
        </div>

        {renderProjectSwitcher()}

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
                {group.title}
              </div>
              {group.items.map(({ id, label, Icon }) => {
                const active = activeView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#E5A93B]/18 dark:bg-[#E5A93B]/14 font-medium text-[#784F00] dark:text-[#FCE7B2]'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[#9A6700] dark:text-[#E5A93B]' : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                    {id === 'projects' && (
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {projects.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 dark:border-white/8 p-4">
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-white/12 bg-[#F1F3F6] dark:bg-[#141922] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:border-[#E5A93B]/50 hover:text-[#784F00] dark:hover:text-[#FCE7B2]"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#9A6700] dark:text-[#E5A93B]" />
            <span>開啟 AI 編導對話窗</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-[264px] flex-col border-r border-slate-300/80 dark:border-white/10 bg-[#ECEEF2] dark:bg-[#0E1117]">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-white/8 px-5">
              <span className="text-base font-bold text-slate-900 dark:text-slate-100">劇影工坊</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderProjectSwitcher()}
            <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.title} className="space-y-1">
                  <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
                    {group.title}
                  </div>
                  {group.items.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigate(id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm whitespace-nowrap ${
                        activeView === id
                          ? 'bg-[#E5A93B]/18 dark:bg-[#E5A93B]/14 font-medium text-[#784F00] dark:text-[#FCE7B2]'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-8 border-b border-slate-200 dark:border-white/8 bg-white/90 dark:bg-[#0B0D10]/90 px-4 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300/80 dark:border-white/10 text-slate-700 dark:text-slate-300 lg:hidden"
              aria-label="開啟選單"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm whitespace-nowrap">
              <button
                type="button"
                onClick={() => navigate('projects')}
                className="text-slate-600 dark:text-slate-400 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
              >
                所有專案
              </button>
              {!isStudioWide && (
                <>
                  <span className="text-slate-600" aria-hidden="true">/</span>
                  <button
                    type="button"
                    onClick={() => navigate('overview')}
                    className="max-w-[200px] truncate text-slate-700 dark:text-slate-300 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    {activeProject.title}
                  </button>
                </>
              )}
              {activeView !== 'projects' && (
                <>
                  <span className="text-slate-600" aria-hidden="true">/</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{VIEW_LABELS[activeView]}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleSetTheme(theme === 'dark' ? 'light' : 'dark')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#E5A93B]/60 hover:text-slate-900 dark:border-white/12 dark:bg-[#141922] dark:text-slate-200 dark:hover:text-[#FCE7B2] whitespace-nowrap shrink-0"
              aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">淺色</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">深色</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] whitespace-nowrap shrink-0"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>AI 編導</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {!hydrated ? (
            <div className="py-12 text-sm text-slate-500">載入工作室專案中…</div>
          ) : (
            <>
              {activeView === 'new' && (
                <NewProjectEntryView
                  projects={projects}
                  settings={settings}
                  onCreateProject={handleCreateProject}
                  onOpenProject={handleOpenProject}
                  onNavigate={navigate}
                />
              )}

              {activeView === 'projects' && (
                <ProjectsHubView
                  projects={projects}
                  activeProjectId={activeProject.id}
                  onOpenProject={handleOpenProject}
                  onCreateProject={handleCreateProject}
                  onOpenNewProjectEntry={() => navigate('new')}
                  onDuplicateProject={handleDuplicateProject}
                  onToggleArchive={handleToggleArchive}
                  onDeleteProject={handleDeleteProject}
                />
              )}

              {activeView === 'overview' && (
                <OverviewView
                  projects={projects}
                  project={activeProject}
                  settings={settings}
                  onSelectProject={(id) => handleOpenProject(id, 'overview')}
                  onCreateProject={(newProj) => {
                    handleCreateProject(newProj);
                  }}
                  onDeleteProject={handleDeleteProject}
                  onUpdateProject={handleUpdateProject}
                  onNavigate={navigate}
                  onOpenEpisode={(epId) => setActiveEpisodeId(epId)}
                />
              )}

              {activeView === 'script' && (
                <ScriptStoryboardView
                  project={activeProject}
                  activeEpisodeId={activeEpisodeId}
                  settings={settings}
                  onSelectEpisode={setActiveEpisodeId}
                  onUpdateProject={handleUpdateProject}
                  onCreateSnapshotBeforeChange={(label, note) => handleCreateSnapshot(label, note)}
                  onNavigate={setActiveView}
                />
              )}

              {activeView === 'bible' && (
                <BibleView
                  project={activeProject}
                  settings={settings}
                  workflows={workflows}
                  onUpdateProject={handleUpdateProject}
                  onAddAsset={handleAddAsset}
                />
              )}

              {activeView === 'video' && (
                <VideoStudioView
                  project={activeProject}
                  activeEpisodeId={activeEpisodeId}
                  settings={settings}
                  workflows={workflows}
                  assets={projectAssets}
                  onSelectEpisode={setActiveEpisodeId}
                  onAddAsset={handleAddAsset}
                />
              )}

              {activeView === 'dubbing' && (
                <DubbingView
                  project={activeProject}
                  activeEpisodeId={activeEpisodeId}
                  settings={settings}
                  assets={projectAssets}
                  onSelectEpisode={setActiveEpisodeId}
                  onUpdateProject={handleUpdateProject}
                  onAddAsset={handleAddAsset}
                />
              )}

              {activeView === 'batch' && (
                <BatchView
                  project={activeProject}
                  settings={settings}
                  onUpdateProject={handleUpdateProject}
                  onAddAsset={handleAddAsset}
                  onCreateSnapshotBeforeChange={(label, note) => handleCreateSnapshot(label, note)}
                />
              )}

              {activeView === 'assets' && (
                <AssetsView
                  project={activeProject}
                  allProjects={projects}
                  assets={projectAssets}
                  allAssets={allAssets}
                  onAddAsset={handleAddAsset}
                  onDeleteAsset={handleDeleteAsset}
                  onUpdateProject={handleUpdateProject}
                />
              )}

              {activeView === 'agents' && (
                <AgentsView
                  project={activeProject}
                  activeEpisode={activeEpisode}
                  settings={settings}
                  overrides={agentOverrides}
                  onUpdateOverrides={handleUpdateAgentOverrides}
                />
              )}

              {activeView === 'comfyui' && (
                <ComfyUIView
                  settings={settings}
                  workflows={workflows}
                  onUpdateSettings={handleUpdateSettings}
                  onSaveWorkflow={handleSaveWorkflow}
                  onDeleteWorkflow={handleDeleteWorkflow}
                />
              )}

              {activeView === 'versions' && (
                <VersionsView
                  project={activeProject}
                  onCreateVersion={handleCreateSnapshot}
                  onRestoreVersion={handleRestoreVersion}
                />
              )}

              {activeView === 'transfer' && (
                <TransferView
                  project={activeProject}
                  activeEpisodeId={activeEpisodeId}
                  settings={settings}
                  onImportProject={(proj) => {
                    handleCreateProject(proj);
                    setActiveView('overview');
                  }}
                  onUpdateProject={handleUpdateProject}
                />
              )}

              {activeView === 'settings' && (
                <SettingsView
                  settings={settings}
                  geminiConfigured={geminiConfigured}
                  customAiTokenSource={customAiTokenSource}
                  onCustomAiTokenSourceChange={setCustomAiTokenSource}
                  theme={theme}
                  onUpdateSettings={handleUpdateSettings}
                  onChangeTheme={handleSetTheme}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Persistent Built-in AI Director Chat Drawer */}
      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        project={activeProject}
        activeEpisode={activeEpisode}
        settings={settings}
        agentOverrides={agentOverrides}
        onUpdateChatHistory={handleUpdateChat}
      />
    </div>
  );
}
