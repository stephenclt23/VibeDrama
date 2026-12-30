import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Loader2,
  Play,
  RotateCcw,
} from 'lucide-react';
import type {
  AgentExecutionStep,
  AgentOrchestrationTrace,
  AgentOverridesMap,
  AIProviderSettings,
  DramaProject,
  Episode,
  StudioAgentId,
  StudioAgentSpec,
} from '../types';
import { buildApiConfig, buildProjectContextSummary, postJson } from '../lib/api';

interface AgentsViewProps {
  project: DramaProject;
  activeEpisode?: Episode;
  settings: AIProviderSettings;
  overrides: AgentOverridesMap;
  onUpdateOverrides: (next: AgentOverridesMap) => void;
}

const STUDIO_MISSIONS = [
  '檢視本集目前的懸疑張力與結尾鉤子，並規劃更好節奏的開場 3 鏡與英文 ComfyUI 提示詞',
  '對目前專案進行完整連戲與量產準備度審校，針對缺失提出具體改寫方向',
  '潤飾本集核心對白的潛台詞，並提供英日雙語自然字幕與配音情緒指導',
];

export function AgentsView({
  project,
  activeEpisode,
  settings,
  overrides,
  onUpdateOverrides,
}: AgentsViewProps) {
  const [agents, setAgents] = useState<StudioAgentSpec[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(true);
  const [selectedAgentId, setSelectedAgentId] = useState<StudioAgentId>('showrunner');
  const [singleTask, setSingleTask] = useState('');
  const [singleRunning, setSingleRunning] = useState(false);
  const [singleResult, setSingleResult] = useState<AgentExecutionStep | null>(null);

  // Orchestration workbench state
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [goal, setGoal] = useState('');
  const [chainIds, setChainIds] = useState<StudioAgentId[]>([
    'scriptwriter',
    'storyboarder',
    'art_director',
  ]);
  const [orchestrating, setOrchestrating] = useState(false);
  const [traces, setTraces] = useState<AgentOrchestrationTrace[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    fetch('/api/agents')
      .then((r) => r.json())
      .then((d: { ok: boolean; agents?: StudioAgentSpec[] }) => {
        if (mounted && Array.isArray(d.agents)) {
          setAgents(d.agents);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingAgents(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const selectedSpec =
    agents.find((a) => a.id === selectedAgentId) || agents[0];

  const getOverride = (id: StudioAgentId) => ({
    enabled: overrides[id]?.enabled !== false,
    model: overrides[id]?.model || '',
    systemInstruction: overrides[id]?.systemInstruction || '',
  });

  const patchOverride = (
    id: StudioAgentId,
    patch: Partial<{ enabled: boolean; model: string; systemInstruction: string }>
  ) => {
    const cur = getOverride(id);
    onUpdateOverrides({
      ...overrides,
      [id]: { ...cur, ...patch },
    });
  };

  const resetOverride = (id: StudioAgentId) => {
    const next = { ...overrides };
    delete next[id];
    onUpdateOverrides(next);
  };

  const toggleChainAgent = (id: StudioAgentId) => {
    setChainIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleRunSingle = async () => {
    if (!selectedSpec || singleRunning) return;
    const task = singleTask.trim() || selectedSpec.sampleTask;
    setSingleRunning(true);
    setError('');
    setSingleResult(null);
    try {
      const ov = getOverride(selectedSpec.id);
      const res = await postJson<{ ok: boolean; result: AgentExecutionStep }>(
        '/api/agents/run',
        {
          agentId: selectedSpec.id,
          task,
          projectContext: buildProjectContextSummary(project, activeEpisode),
          customSystemInstruction: ov.systemInstruction || undefined,
          modelOverride: ov.model || undefined,
          config: buildApiConfig(settings),
        }
      );
      setSingleResult(res.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : '執行單一代理失敗');
    } finally {
      setSingleRunning(false);
    }
  };

  const handleOrchestrate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || orchestrating) return;
    setOrchestrating(true);
    setError('');
    try {
      const res = await postJson<{ ok: boolean; trace: AgentOrchestrationTrace }>(
        '/api/agents/orchestrate',
        {
          goal: goal.trim(),
          mode,
          selectedAgentIds: mode === 'manual' ? chainIds : [],
          projectContext: buildProjectContextSummary(project, activeEpisode),
          overrides,
          config: buildApiConfig(settings),
        }
      );
      setTraces((prev) => [res.trace, ...prev].slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : '多代理協作執行失敗');
    } finally {
      setOrchestrating(false);
    }
  };

  const agentNameById = (id: StudioAgentId) =>
    agents.find((a) => a.id === id)?.name || id;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          AI 協作代理架構
        </h1>
        <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-400">
          工作室由總編導協調代理統籌 5 位專責代理（編劇、分鏡、美術提示詞、在地化配音、連戲審校），每位代理擁有獨立職責、專屬指令與模型設定，並支援跨代理自動交接。目前專案脈絡：
          <span className="ml-1 text-slate-800 dark:text-slate-200">
            {project.title}
            {activeEpisode ? ` · 第 ${activeEpisode.episodeNumber} 集` : ''}
          </span>
        </p>
      </div>

      {/* Multi-Agent Orchestrator Workbench */}
      <section className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">多代理協作任務派發</h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              輸入一次目標，系統會依順序交棒給各代理執行並保留前一棒輸出作為交接脈絡。
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
            <button
              type="button"
              onClick={() => setMode('auto')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                mode === 'auto'
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Showrunner 自動分派
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                mode === 'manual'
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              手動串接順序
            </button>
          </div>
        </div>

        <form onSubmit={handleOrchestrate} className="space-y-4">
          {mode === 'manual' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400">選擇執行鏈：</span>
              {agents
                .filter((a) => a.id !== 'showrunner')
                .map((a) => {
                  const idx = chainIds.indexOf(a.id);
                  const active = idx !== -1;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleChainAgent(a.id)}
                      className={`rounded-md border px-2.5 py-1.5 transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5A93B]/60 bg-[#E5A93B]/18 dark:bg-[#E5A93B]/14 text-[#784F00] dark:text-[#FCE7B2]'
                          : 'border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {active ? `${idx + 1}. ` : ''}
                      {a.name.replace('代理', '')}
                    </button>
                  );
                })}
            </div>
          )}

          <textarea
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="例如：檢視本集結尾鉤子是否夠強，提出更緊張的分鏡改法並補齊對應的英文 ComfyUI 提示詞…"
            className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span className="text-slate-500">快捷任務：</span>
              {STUDIO_MISSIONS.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setGoal(m)}
                  className="underline decoration-slate-400/50 dark:decoration-white/15 underline-offset-4 hover:text-[#9A6700] dark:hover:text-[#E5A93B]"
                >
                  任務範本 {i + 1}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={orchestrating || !goal.trim() || (mode === 'manual' && chainIds.length === 0)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E5A93B] px-5 py-2 text-xs font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {orchestrating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>協作執行中…</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>啟動代理協作</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
            {error}
          </div>
        )}

        {/* Latest Trace */}
        {traces.length > 0 && (
          <div className="mt-6 space-y-4 border-t border-slate-200 dark:border-white/8 pt-5">
            {traces.map((trace) => (
              <div key={trace.id} className="space-y-3 rounded-lg border border-slate-200 dark:border-white/8 bg-[#ECEEF2] dark:bg-[#0E1117] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{trace.goal}</span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {trace.mode === 'auto' ? '自動規劃' : '手動串接'} · {trace.executedSteps.length} 棒 ·{' '}
                    {new Date(trace.createdAt).toLocaleTimeString('zh-TW', { hour12: false })}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">分派策略：{trace.rationale}</p>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#784F00] dark:text-[#FCE7B2]">
                  {trace.executedSteps.map((s, idx) => (
                    <span key={`${trace.id}_${idx}`} className="inline-flex items-center gap-2">
                      <span>
                        {idx + 1}. {s.agentName}
                      </span>
                      {idx < trace.executedSteps.length - 1 && (
                        <ArrowRight className="h-3 w-3 text-slate-500" />
                      )}
                    </span>
                  ))}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-white/6 border-t border-slate-200/80 dark:border-white/6">
                  {trace.executedSteps.map((step, idx) => {
                    const key = `${trace.id}_${step.agentId}_${idx}`;
                    return (
                      <div key={key} className="space-y-2 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                              STEP {idx + 1}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{step.agentName}</span>
                            <span className="text-slate-500" aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                              {step.model} · {step.durationMs}ms
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(key, step.output)}
                            className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            {copiedKey === key ? (
                              <Check className="h-3 w-3 text-[#9A6700] dark:text-[#E5A93B]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedKey === key ? '已複製' : '複製輸出'}</span>
                          </button>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">指派任務：{step.task}</p>
                        <div className="whitespace-pre-wrap rounded-lg bg-slate-100 dark:bg-[#090B0E] p-3.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                          {step.output}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Roster + Inspector */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">專責代理編制 ({agents.length})</h2>
          {loadingAgents ? (
            <div className="py-6 text-xs text-slate-500">載入代理清單…</div>
          ) : (
            <div className="space-y-2.5">
              {agents.map((agent) => {
                const ov = getOverride(agent.id);
                const selected = agent.id === selectedSpec?.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => {
                      setSelectedAgentId(agent.id);
                      setSingleResult(null);
                    }}
                    className={`flex w-full flex-col gap-1.5 rounded-xl border p-4 text-left transition-colors ${
                      selected
                        ? 'border-[#E5A93B]/60 bg-slate-100 dark:bg-[#171C25]'
                        : 'border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] hover:border-slate-300 dark:hover:border-white/18'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{agent.name}</span>
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {ov.enabled ? ov.model || agent.defaultModel : '已停用'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{agent.roleTitle}</p>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {agent.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Agent Inspector & Direct Test */}
        {selectedSpec && (
          <div className="space-y-5 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 dark:border-white/6 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedSpec.name}</h3>
                <p className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                  {selectedSpec.englishName} · {selectedSpec.id}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {selectedSpec.id !== 'showrunner' && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={getOverride(selectedSpec.id).enabled}
                      onChange={(e) =>
                        patchOverride(selectedSpec.id, { enabled: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-[#E5A93B]"
                    />
                    <span>參與自動協作</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => resetOverride(selectedSpec.id)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>恢復預設</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-medium text-slate-700 dark:text-slate-300">核心職責</div>
              <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                {selectedSpec.responsibilities.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
              <div className="pt-2 text-slate-600 dark:text-slate-400">
                交接對象：
                <span className="ml-1 text-slate-800 dark:text-slate-200">
                  {selectedSpec.handoffTargets.map(agentNameById).join('、')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-200/80 dark:border-white/6 pt-4">
              <div>
                <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                  指定模型覆寫（留空則使用預設 {selectedSpec.defaultModel}）
                </label>
                {settings.provider === 'gemini' ? (
                  <select
                    value={getOverride(selectedSpec.id).model}
                    onChange={(e) =>
                      patchOverride(selectedSpec.id, { model: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">預設 ({selectedSpec.defaultModel})</option>
                    <option value="gemini-helium">gemini-helium</option>
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                  </select>
                ) : (
                  <input
                    value={getOverride(selectedSpec.id).model}
                    onChange={(e) =>
                      patchOverride(selectedSpec.id, { model: e.target.value })
                    }
                    placeholder={`留空則沿用全域 ${settings.model}`}
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                  系統角色指令（System Instruction，自動儲存於本機）
                </label>
                <textarea
                  rows={5}
                  value={
                    getOverride(selectedSpec.id).systemInstruction ||
                    selectedSpec.defaultSystemInstruction
                  }
                  onChange={(e) =>
                    patchOverride(selectedSpec.id, { systemInstruction: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                />
              </div>
            </div>

            {/* Direct Single-Agent Test */}
            <div className="space-y-3 border-t border-slate-200/80 dark:border-white/6 pt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                單獨測試指派任務給 {selectedSpec.name}
              </label>
              <textarea
                rows={2}
                value={singleTask}
                onChange={(e) => setSingleTask(e.target.value)}
                placeholder={selectedSpec.sampleTask}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
              />
              <button
                type="button"
                disabled={singleRunning}
                onClick={handleRunSingle}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/50 bg-[#E5A93B]/15 dark:bg-[#E5A93B]/12 px-4 py-2 text-xs font-semibold text-[#784F00] dark:text-[#FCE7B2] hover:bg-[#E5A93B]/20 disabled:opacity-45"
              >
                {singleRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>{singleRunning ? '執行中…' : '單獨執行測試'}</span>
              </button>

              {singleResult && (
                <div className="space-y-2 rounded-lg border border-slate-200 dark:border-white/8 bg-slate-100 dark:bg-[#090B0E] p-3.5">
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                    <span>
                      {singleResult.agentName} · {singleResult.model} · {singleResult.durationMs}ms
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('single', singleResult.output)}
                      className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      {copiedKey === 'single' ? '已複製' : '複製'}
                    </button>
                  </div>
                  <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                    {singleResult.output}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
