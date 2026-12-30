import { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AIProviderSettings,
  ComfyBindingKey,
  ComfyParamType,
  ComfyWorkflowDefinition,
  ComfyWorkflowParam,
} from '../types';
import {
  autoDetectComfyParams,
  buildPatchedComfyWorkflow,
  inspectComfyNodes,
  postJson,
  type ComfyInspectedInput,
  type ComfyInspectedNode,
} from '../lib/api';
import { convertComfyUiToApi, isComfyUiLayoutJson } from '../lib/comfyConverter';

interface ComfyUIViewProps {
  settings: AIProviderSettings;
  workflows: ComfyWorkflowDefinition[];
  onUpdateSettings: (patch: Partial<AIProviderSettings>) => void;
  onSaveWorkflow: (wf: ComfyWorkflowDefinition) => Promise<void>;
  onDeleteWorkflow: (id: string) => Promise<void>;
}

const BINDING_OPTIONS: Array<{ value: ComfyBindingKey; label: string }> = [
  { value: 'none', label: '不自動綁定（手動填寫）' },
  { value: 'prompt', label: '綁定正向提示詞 {{prompt}}' },
  { value: 'negative_prompt', label: '綁定負向提示詞 {{negative_prompt}}' },
  { value: 'seed', label: '綁定隨機種子 {{seed}}' },
  { value: 'width', label: '綁定寬度 {{width}}' },
  { value: 'height', label: '綁定高度 {{height}}' },
  { value: 'steps', label: '綁定步數 {{steps}}' },
  { value: 'cfg', label: '綁定 CFG {{cfg}}' },
  { value: 'character_ref', label: '綁定參考圖 {{character_ref}}' },
  { value: 'filename_prefix', label: '綁定輸出檔名前綴' },
];

export function ComfyUIView({
  settings,
  workflows,
  onUpdateSettings,
  onSaveWorkflow,
  onDeleteWorkflow,
}: ComfyUIViewProps) {
  const [selectedId, setSelectedId] = useState(workflows[0]?.id || '');
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testValues, setTestValues] = useState<Record<string, string | number>>({});
  const [running, setRunning] = useState(false);
  const [promptId, setPromptId] = useState('');
  const [historyOutputs, setHistoryOutputs] = useState<Array<{ filename: string; subfolder: string; type: string }>>([]);
  const [showPayload, setShowPayload] = useState(false);
  const [showNodeBrowser, setShowNodeBrowser] = useState(false);
  const [nodeSearch, setNodeSearch] = useState('');
  const [onlyMappableNodes, setOnlyMappableNodes] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const activeWf = workflows.find((w) => w.id === selectedId) || workflows[0];

  const inspectedNodes = useMemo(
    () => (activeWf ? inspectComfyNodes(activeWf.workflowJson) : []),
    [activeWf]
  );

  const mappedKeys = useMemo(() => {
    const map = new Map<string, ComfyWorkflowParam>();
    for (const p of activeWf?.params || []) {
      map.set(`${p.nodeId}::${p.inputKey}`, p);
    }
    return map;
  }, [activeWf]);

  const filteredNodes = useMemo(() => {
    const q = nodeSearch.trim().toLowerCase();
    return inspectedNodes.filter((node) => {
      if (onlyMappableNodes && node.mappableInputs.length === 0) return false;
      if (!q) return true;
      return (
        node.nodeId.toLowerCase().includes(q) ||
        node.title.toLowerCase().includes(q) ||
        node.classType.toLowerCase().includes(q) ||
        node.mappableInputs.some((inp) => inp.key.toLowerCase().includes(q))
      );
    });
  }, [inspectedNodes, nodeSearch, onlyMappableNodes]);

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnStatus(null);
    try {
      const res = await postJson<{
        ok: boolean;
        stats?: { devices?: Array<{ name?: string }> };
        error?: string;
      }>('/api/comfyui/status', { serverUrl: settings.comfyServerUrl });
      const gpuName = res.stats?.devices?.[0]?.name || '已偵測系統資訊';
      setConnStatus({ ok: true, msg: `連線成功（${gpuName}）` });
    } catch (err) {
      setConnStatus({
        ok: false,
        msg: err instanceof Error ? err.message : '無法連線至 ComfyUI',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleUploadWorkflowFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('請上傳有效的 ComfyUI Workflow JSON 檔（支援 API 格式與介面排版格式）');
      }

      let wfJson: ComfyWorkflowDefinition['workflowJson'];
      let formatNote = '';
      let extraNotes: string[] = [];

      if (isComfyUiLayoutJson(parsed)) {
        const converted = convertComfyUiToApi(parsed);
        wfJson = converted.workflowJson;
        formatNote = `（已由介面排版格式自動轉換，略過 ${converted.skippedNodes} 個輔助節點）`;
        if (converted.mutedOrBypassedCount > 0) {
          extraNotes.push(`${converted.mutedOrBypassedCount} 個停用/略過節點`);
        }
        if (converted.fallbackWidgetNodes.length > 0) {
          extraNotes.push(
            `${converted.fallbackWidgetNodes.length} 個自訂節點使用 widget_N 暫代欄位名稱`
          );
        }
      } else {
        wfJson = parsed as ComfyWorkflowDefinition['workflowJson'];
      }

      const nodeList = inspectComfyNodes(wfJson);
      if (nodeList.length === 0) {
        throw new Error('檔案中找不到任何可用的 ComfyUI 節點');
      }

      const detected = autoDetectComfyParams(wfJson);
      const totalInputs = nodeList.reduce((sum, n) => sum + n.mappableInputs.length, 0);
      const newWf: ComfyWorkflowDefinition = {
        id: `wf_${Date.now()}`,
        name: file.name.replace(/\.json$/i, ''),
        purpose: 'character',
        description: `自動匯入自 ${file.name}${formatNote}，共 ${nodeList.length} 個節點、${totalInputs} 個可用輸入參數（已自動映射 ${detected.length} 項）。`,
        workflowJson: wfJson,
        params: detected,
        updatedAt: new Date().toISOString(),
      };
      await onSaveWorkflow(newWf);
      setSelectedId(newWf.id);
      setShowNodeBrowser(true);
      setNodeSearch('');
      setNotice(
        `已匯入「${newWf.name}」${formatNote}：共 ${nodeList.length} 個節點、${totalInputs} 個可用輸入參數，已自動映射 ${detected.length} 項。${
          extraNotes.length > 0 ? ` 提醒：${extraNotes.join('；')}。` : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析 Workflow JSON 失敗');
    } finally {
      e.target.value = '';
    }
  };

  const toggleNodeInputMapping = (node: ComfyInspectedNode, inp: ComfyInspectedInput) => {
    if (!activeWf) return;
    const key = `${node.nodeId}::${inp.key}`;
    const existing = mappedKeys.get(key);
    if (existing) {
      onSaveWorkflow({
        ...activeWf,
        updatedAt: new Date().toISOString(),
        params: activeWf.params.filter((p) => p.id !== existing.id),
      });
      return;
    }
    const newParam: ComfyWorkflowParam = {
      id: `param_${node.nodeId}_${inp.key}_${Date.now()}`,
      label: `${node.title} · ${inp.key}`,
      nodeId: node.nodeId,
      inputKey: inp.key,
      type: inp.inferredType,
      binding: inp.suggestedBinding,
      defaultValue: typeof inp.value === 'boolean' ? String(inp.value) : inp.value,
    };
    onSaveWorkflow({
      ...activeWf,
      updatedAt: new Date().toISOString(),
      params: [...activeWf.params, newParam],
    });
  };

  const updateParam = (paramId: string, patch: Partial<ComfyWorkflowParam>) => {
    if (!activeWf) return;
    const next: ComfyWorkflowDefinition = {
      ...activeWf,
      updatedAt: new Date().toISOString(),
      params: activeWf.params.map((p) => (p.id === paramId ? { ...p, ...patch } : p)),
    };
    onSaveWorkflow(next);
  };

  const addParam = () => {
    if (!activeWf) return;
    const firstNodeId = Object.keys(activeWf.workflowJson)[0] || '1';
    const next: ComfyWorkflowDefinition = {
      ...activeWf,
      updatedAt: new Date().toISOString(),
      params: [
        ...activeWf.params,
        {
          id: `param_${Date.now()}`,
          label: '自訂輸入參數',
          nodeId: firstNodeId,
          inputKey: 'text',
          type: 'text',
          binding: 'none',
          defaultValue: '',
        },
      ],
    };
    onSaveWorkflow(next);
  };

  const deleteParam = (paramId: string) => {
    if (!activeWf) return;
    onSaveWorkflow({
      ...activeWf,
      updatedAt: new Date().toISOString(),
      params: activeWf.params.filter((p) => p.id !== paramId),
    });
  };

  const reorderParams = (fromIdx: number, toIdx: number) => {
    if (!activeWf || fromIdx === toIdx) return;
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= activeWf.params.length ||
      toIdx >= activeWf.params.length
    ) {
      return;
    }
    const nextParams = [...activeWf.params];
    const [moved] = nextParams.splice(fromIdx, 1);
    nextParams.splice(toIdx, 0, moved);
    onSaveWorkflow({
      ...activeWf,
      updatedAt: new Date().toISOString(),
      params: nextParams,
    });
  };

  const handleRunTest = async () => {
    if (!activeWf) return;
    setRunning(true);
    setError('');
    setNotice('');
    setHistoryOutputs([]);
    try {
      const patched = buildPatchedComfyWorkflow(activeWf, testValues);
      const res = await postJson<{ ok: boolean; result: { prompt_id?: string } }>(
        '/api/comfyui/run',
        { serverUrl: settings.comfyServerUrl, workflow: patched }
      );
      const id = res.result?.prompt_id || '';
      setPromptId(id);
      setNotice(`已送出 ComfyUI 任務！Prompt ID: ${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '執行失敗');
    } finally {
      setRunning(false);
    }
  };

  const handlePollHistory = async () => {
    if (!promptId) return;
    setError('');
    try {
      const res = await postJson<{
        ok: boolean;
        entry: {
          outputs?: Record<
            string,
            { images?: Array<{ filename: string; subfolder: string; type: string }> }
          >;
        } | null;
      }>('/api/comfyui/history', { serverUrl: settings.comfyServerUrl, promptId });
      if (!res.entry) {
        setNotice('任務仍在佇列或算圖中，請稍候再重新查詢。');
        return;
      }
      const imgs: Array<{ filename: string; subfolder: string; type: string }> = [];
      Object.values(res.entry.outputs || {}).forEach((nodeOut) => {
        (nodeOut.images || []).forEach((img) => imgs.push(img));
      });
      setHistoryOutputs(imgs);
      setNotice(imgs.length ? `算圖完成，共取得 ${imgs.length} 張輸出！` : '任務完成但無圖片輸出節點。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '查詢結果失敗');
    }
  };

  return (
    <div className="space-y-6">
      {/* Server Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
        <div className="min-w-[260px] flex-1">
          <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
            外部 ComfyUI 伺服器位址（透過後端 /api/comfyui/* 代理避免 CORS 阻擋）
          </label>
          <input
            value={settings.comfyServerUrl}
            onChange={(e) => onUpdateSettings({ comfyServerUrl: e.target.value })}
            placeholder="http://127.0.0.1:8188"
            className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingConn}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 hover:bg-slate-900/6 dark:hover:bg-white/6 whitespace-nowrap shrink-0"
          >
            {testingConn ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>測試連線</span>
          </button>
          <input
            ref={uploadRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleUploadWorkflowFile}
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3.5 py-2 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>上傳 Workflow JSON</span>
          </button>
        </div>
        {connStatus && (
          <div
            className={`w-full rounded-lg border px-3 py-2 text-xs ${
              connStatus.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-200'
            }`}
          >
            {connStatus.msg}
          </div>
        )}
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Workflow List */}
        <div className="space-y-3 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">已儲存工作流</h3>
          {workflows.map((wf) => {
            const isSelected = wf.id === activeWf?.id;
            const isImgDefault = settings.activeImageWorkflowId === wf.id;
            const isVidDefault = settings.activeVideoWorkflowId === wf.id;
            return (
              <div
                key={wf.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isSelected
                    ? 'border-[#E5A93B]/50 bg-[#F8F9FB] dark:bg-[#161A22]'
                    : 'border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] hover:border-slate-300 dark:hover:border-white/15'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(wf.id)}
                  className="w-full space-y-1 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{wf.name}</span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {wf.params.length} 參數
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{wf.description}</p>
                </button>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-white/6 pt-2.5 text-[11px]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ activeImageWorkflowId: wf.id })}
                      className={`inline-flex items-center gap-1 ${
                        isImgDefault ? 'text-[#9A6700] dark:text-[#E5A93B]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {isImgDefault && <Check className="h-3 w-3" />}
                      設為預設生圖
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ activeVideoWorkflowId: wf.id })}
                      className={`inline-flex items-center gap-1 ${
                        isVidDefault ? 'text-[#9A6700] dark:text-[#E5A93B]' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {isVidDefault && <Check className="h-3 w-3" />}
                      設為預設影片
                    </button>
                  </div>
                  {workflows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteWorkflow(wf.id)}
                      className="text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Parameter Mapping Editor */}
        {activeWf && (
          <div className="space-y-5 lg:col-span-8">
            <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{activeWf.name}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    定義 Workflow 節點輸入參數與短劇欄位（Prompt / Seed / 參考圖 / 尺寸）的映射關係
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNodeBrowser((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                      showNodeBrowser
                        ? 'border-[#E5A93B]/60 bg-[#E5A93B]/14 text-[#784F00] dark:text-[#FCE7B2]'
                        : 'border-slate-300 dark:border-white/12 text-slate-800 dark:text-slate-200 hover:bg-slate-900/6 dark:hover:bg-white/6'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>
                      可用節點 ({inspectedNodes.length})
                    </span>
                    {showNodeBrowser ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={addParam}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-900/6 dark:hover:bg-white/6 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>新增參數映射</span>
                  </button>
                </div>
              </div>

              {/* Available Nodes & Inputs Browser */}
              {showNodeBrowser && (
                <div className="mb-5 space-y-3 rounded-lg border border-slate-200 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Workflow 可用節點與輸入參數（點擊即可加入或移除映射）
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                        <input
                          value={nodeSearch}
                          onChange={(e) => setNodeSearch(e.target.value)}
                          placeholder="搜尋節點 ID、類型或參數…"
                          className="w-48 rounded-md border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] py-1 pl-7 pr-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setOnlyMappableNodes((v) => !v)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                          onlyMappableNodes
                            ? 'border-[#E5A93B]/50 bg-[#E5A93B]/14 text-[#784F00] dark:text-[#FCE7B2]'
                            : 'border-slate-300/80 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {onlyMappableNodes ? '僅顯示含參數節點' : '顯示全部節點'}
                      </button>
                    </div>
                  </div>

                  {filteredNodes.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      找不到符合條件的節點或可映射參數。
                    </div>
                  ) : (
                    <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                      {filteredNodes.map((node) => (
                        <div
                          key={node.nodeId}
                          className="rounded-lg border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                            <div className="flex min-w-0 items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
                                #{node.nodeId}
                              </span>
                              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                                {node.title}
                              </span>
                              {node.classType !== node.title && (
                                <span className="font-mono text-[11px] text-slate-500">
                                  · {node.classType}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {node.mappableInputs.length} 個可用輸入
                              {node.linkedInputCount > 0 ? ` · ${node.linkedInputCount} 條節點連線` : ''}
                            </span>
                          </div>

                          {node.mappableInputs.length > 0 && (
                            <div className="divide-y divide-slate-200/80 dark:divide-white/6 border-t border-slate-200/80 dark:border-white/6">
                              {node.mappableInputs.map((inp) => {
                                const isMapped = mappedKeys.has(`${node.nodeId}::${inp.key}`);
                                const preview =
                                  typeof inp.value === 'string'
                                    ? inp.value.length > 48
                                      ? `${inp.value.slice(0, 48)}…`
                                      : inp.value || '（空字串）'
                                    : String(inp.value);
                                return (
                                  <div
                                    key={inp.key}
                                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                                  >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                                          {inp.key}
                                        </span>
                                        <span className="text-[11px] text-slate-500">
                                          {inp.valueType}
                                          {inp.suggestedBinding !== 'none'
                                            ? ` · 建議 ${inp.suggestedBinding}`
                                            : ''}
                                        </span>
                                      </div>
                                      <div className="truncate font-mono text-[11px] text-slate-500">
                                        預設：{preview}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleNodeInputMapping(node, inp)}
                                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                        isMapped
                                          ? 'bg-[#E5A93B]/18 text-[#784F00] hover:bg-red-500/15 hover:text-red-700 dark:bg-[#E5A93B]/15 dark:text-[#FCE7B2] dark:hover:text-red-300'
                                          : 'border border-slate-300 dark:border-white/12 text-slate-700 dark:text-slate-200 hover:border-[#E5A93B]/60 hover:text-[#9A6700] dark:hover:text-[#FCE7B2]'
                                      }`}
                                    >
                                      {isMapped ? (
                                        <>
                                          <Check className="h-3 w-3" />
                                          <span>已映射</span>
                                        </>
                                      ) : (
                                        <>
                                          <Plus className="h-3 w-3" />
                                          <span>加入映射</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                {activeWf.params.length === 0 && (
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/12 py-8 text-center text-xs text-slate-500">
                    尚未映射任何參數，請點擊上方「可用節點」挑選節點輸入，或按「新增參數映射」。
                  </div>
                )}
                {activeWf.params.length > 1 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    拖曳左側把手即可重新排序，下方「工作流測試執行」會同步依照此順序顯示全部參數。
                  </p>
                )}
                {activeWf.params.map((p, idx) => {
                  const selectedNode = inspectedNodes.find((n) => n.nodeId === p.nodeId);
                  const availableKeys = selectedNode?.mappableInputs.map((i) => i.key) || [];
                  const hasCustomKey = p.inputKey && !availableKeys.includes(p.inputKey);
                  const isDragging = dragIndex === idx;
                  const isDropTarget =
                    dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;
                  return (
                    <div
                      key={p.id}
                      data-param-row="true"
                      onDragStart={(e) => {
                        setDragIndex(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (dragIndex === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverIndex !== idx) setDragOverIndex(idx);
                      }}
                      onDragLeave={() => {
                        if (dragOverIndex === idx) setDragOverIndex(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromRaw = e.dataTransfer.getData('text/plain');
                        const fromIdx =
                          dragIndex !== null
                            ? dragIndex
                            : fromRaw !== ''
                              ? Number(fromRaw)
                              : -1;
                        if (Number.isInteger(fromIdx) && fromIdx >= 0) {
                          reorderParams(fromIdx, idx);
                        }
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={(e) => {
                        e.currentTarget.draggable = false;
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={`flex items-start gap-2 rounded-lg border p-3 transition-colors md:items-center ${
                        isDragging
                          ? 'opacity-45 border-[#E5A93B]/60 bg-[#E5A93B]/8'
                          : isDropTarget
                            ? 'border-[#E5A93B] bg-[#E5A93B]/10 ring-1 ring-[#E5A93B]/50'
                            : 'border-slate-200/80 dark:border-white/6 bg-[#F8F9FB] dark:bg-[#0B0D10]'
                      }`}
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          const row = e.currentTarget.closest<HTMLElement>('[data-param-row="true"]');
                          if (row) row.draggable = true;
                        }}
                        onMouseUp={(e) => {
                          const row = e.currentTarget.closest<HTMLElement>('[data-param-row="true"]');
                          if (row) row.draggable = false;
                        }}
                        aria-label={`拖曳排序 ${p.label}`}
                        title="拖曳排序"
                        className="mt-1 shrink-0 cursor-grab rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 active:cursor-grabbing dark:text-slate-500 dark:hover:bg-white/10 dark:hover:text-slate-200 md:mt-0"
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 md:grid-cols-12">
                      <input
                        value={p.label}
                        onChange={(e) => updateParam(p.id, { label: e.target.value })}
                        placeholder="參數顯示名稱"
                        className="rounded border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 md:col-span-3 focus:border-[#E5A93B] focus:outline-none"
                      />
                      <div className="flex gap-1.5 md:col-span-3">
                        <select
                          value={p.nodeId}
                          onChange={(e) => {
                            const nextNodeId = e.target.value;
                            const nextNode = inspectedNodes.find((n) => n.nodeId === nextNodeId);
                            const nextInputKey =
                              nextNode?.mappableInputs.find((i) => i.key === p.inputKey)?.key ||
                              nextNode?.mappableInputs[0]?.key ||
                              p.inputKey;
                            updateParam(p.id, { nodeId: nextNodeId, inputKey: nextInputKey });
                          }}
                          className="w-28 shrink-0 rounded border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-1.5 py-1.5 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                        >
                          {inspectedNodes.map((n) => (
                            <option key={n.nodeId} value={n.nodeId}>
                              #{n.nodeId} · {n.title}
                            </option>
                          ))}
                        </select>
                        <select
                          value={p.inputKey}
                          onChange={(e) => updateParam(p.id, { inputKey: e.target.value })}
                          className="min-w-0 flex-1 rounded border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2 py-1.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        >
                          {hasCustomKey && (
                            <option value={p.inputKey}>{p.inputKey}（自訂）</option>
                          )}
                          {availableKeys.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </div>
                      <select
                        value={p.type}
                        onChange={(e) =>
                          updateParam(p.id, { type: e.target.value as ComfyParamType })
                        }
                        className="rounded border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 md:col-span-2"
                      >
                        <option value="text">單行文字</option>
                        <option value="textarea">多行提示詞</option>
                        <option value="number">數值</option>
                        <option value="seed">隨機種子</option>
                        <option value="image">圖片上傳</option>
                        <option value="select">選單</option>
                      </select>
                      <div className="flex items-center gap-1.5 md:col-span-4">
                        <select
                          value={p.binding}
                          onChange={(e) =>
                            updateParam(p.id, { binding: e.target.value as ComfyBindingKey })
                          }
                          className="min-w-0 flex-1 rounded border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2 py-1.5 text-xs text-[#784F00] dark:text-[#FDECC4]"
                        >
                          {BINDING_OPTIONS.map((b) => (
                            <option key={b.value} value={b.value}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => deleteParam(p.id)}
                          className="rounded p-1.5 text-slate-500 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Test Runner */}
            <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">工作流測試執行</h3>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    共 {activeWf.params.length} 項參數
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPayload((s) => !s)}
                  className="text-xs text-slate-600 dark:text-slate-400 hover:text-[#9A6700] dark:hover:text-[#E5A93B]"
                >
                  {showPayload ? '隱藏 JSON Payload' : '預覽送出 JSON'}
                </button>
              </div>

              {activeWf.params.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/12 py-6 text-center text-xs text-slate-500">
                  尚未設定任何映射參數，可先從上方加入節點輸入。
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {activeWf.params.map((p) => (
                    <div key={p.id} className={p.type === 'textarea' ? 'sm:col-span-2' : ''}>
                      <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">{p.label}</label>
                      {p.type === 'textarea' ? (
                        <textarea
                          rows={2}
                          value={String(testValues[p.id] ?? p.defaultValue ?? '')}
                          onChange={(e) =>
                            setTestValues((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-full rounded-md border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        />
                      ) : (
                        <input
                          value={String(testValues[p.id] ?? p.defaultValue ?? '')}
                          onChange={(e) =>
                            setTestValues((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-full rounded-md border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {showPayload && (
                <pre className="max-h-60 overflow-auto rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-3 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  {JSON.stringify(buildPatchedComfyWorkflow(activeWf, testValues), null, 2)}
                </pre>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunTest}
                  disabled={running}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] disabled:opacity-45"
                >
                  {running ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>送出至 ComfyUI 執行</span>
                </button>
                {promptId && (
                  <button
                    type="button"
                    onClick={handlePollHistory}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-900/6 dark:hover:bg-white/6"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>查詢結果 ({promptId.slice(0, 8)}…)</span>
                  </button>
                )}
              </div>

              {historyOutputs.length > 0 && (
                <div className="grid grid-cols-2 gap-3 pt-2">
                  {historyOutputs.map((img, i) => {
                    const url = `/api/comfyui/view?serverUrl=${encodeURIComponent(
                      settings.comfyServerUrl
                    )}&filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(
                      img.subfolder
                    )}&type=${encodeURIComponent(img.type)}`;
                    return (
                      <a
                        key={i}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="overflow-hidden rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10]"
                      >
                        <img src={url} alt={img.filename} className="aspect-square w-full object-cover" />
                        <p className="truncate px-2 py-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {img.filename}
                        </p>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
