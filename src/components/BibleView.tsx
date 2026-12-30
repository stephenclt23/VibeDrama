import { useRef, useState } from 'react';
import { Loader2, Plus, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react';
import {
  VOICE_OPTIONS,
  type AIProviderSettings,
  type CharacterProfile,
  type ComfyWorkflowDefinition,
  type DramaProject,
  type LocationProfile,
  type MediaAsset,
  type PropProfile,
  type VoiceName,
} from '../types';
import { buildApiConfig, buildPatchedComfyWorkflow, postJson } from '../lib/api';
import {
  buildScriptDigestFromProject,
  mergeExtractedBible,
  type ExtractedBiblePayload,
} from '../lib/bibleExtractor';
import { MediaThumb } from './MediaThumb';

interface BibleViewProps {
  project: DramaProject;
  settings: AIProviderSettings;
  workflows: ComfyWorkflowDefinition[];
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
  onAddAsset: (asset: MediaAsset) => Promise<void>;
}

type BibleTab = 'character' | 'location' | 'prop';

export function BibleView({
  project,
  settings,
  workflows,
  onUpdateProject,
  onAddAsset,
}: BibleViewProps) {
  const [tab, setTab] = useState<BibleTab>('character');
  const [enriching, setEnriching] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [comfyBusyId, setComfyBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const uploadTargetRef = useRef<{ kind: BibleTab; id: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExtractFromScript = async () => {
    const scriptText = buildScriptDigestFromProject(project);
    if (!scriptText) {
      setError('目前專案的「劇本與分鏡」尚未有內容，請先匯入或生成劇本後再提取。');
      return;
    }
    setExtracting(true);
    setError('');
    setNotice('');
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

      setNotice(
        `已依據劇本完成提取：新增 ${counts.addedChars} 位角色、${counts.addedLocs} 個場地、${counts.addedProps} 件道具${
          counts.updatedCount > 0 ? `（並補齊 ${counts.updatedCount} 項既有條目欄位，保留原參考圖）` : ''
        }。`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '從劇本提取設定失敗');
    } finally {
      setExtracting(false);
    }
  };

  const activeTabCount =
    tab === 'character'
      ? project.characters.length
      : tab === 'location'
        ? project.locations.length
        : project.props.length;

  const handleEnrichPrompts = async () => {
    setEnriching(true);
    setError('');
    setNotice('');
    try {
      const items =
        tab === 'character'
          ? project.characters.map((c) => ({
              id: c.id,
              name: c.name,
              description: `${c.role}, age ${c.age}, ${c.appearance}, outfit: ${c.outfit}, ${c.personality}`,
            }))
          : tab === 'location'
            ? project.locations.map((l) => ({
                id: l.id,
                name: l.name,
                description: `${l.timeOfDay}, ${l.mood}, ${l.description}`,
              }))
            : project.props.map((p) => ({
                id: p.id,
                name: p.name,
                description: `${p.material}, ${p.significance}`,
              }));

      if (!items.length) return;

      const res = await postJson<{
        ok: boolean;
        data: { results: Array<{ id: string; visualPrompt: string; negativePrompt: string }> };
      }>('/api/ai/generate-bible-prompts', {
        items,
        category: tab,
        visualStyle: project.visualStyle,
        config: buildApiConfig(settings),
      });

      const byId = new Map((res.data.results || []).map((r) => [r.id, r]));
      onUpdateProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        characters:
          tab === 'character'
            ? prev.characters.map((c) =>
                byId.has(c.id) ? { ...c, ...byId.get(c.id)! } : c
              )
            : prev.characters,
        locations:
          tab === 'location'
            ? prev.locations.map((l) =>
                byId.has(l.id) ? { ...l, ...byId.get(l.id)! } : l
              )
            : prev.locations,
        props:
          tab === 'prop'
            ? prev.props.map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id)! } : p))
            : prev.props,
      }));
      setNotice('已批次優化本分頁的英文 ComfyUI 視覺提示詞。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '優化提示詞失敗');
    } finally {
      setEnriching(false);
    }
  };

  const handleComfyGenerate = async (
    id: string,
    name: string,
    visualPrompt: string,
    negativePrompt: string
  ) => {
    const wf =
      workflows.find((w) => w.id === settings.activeImageWorkflowId) || workflows[0];
    if (!wf) {
      setError('尚未設定 ComfyUI 生圖 Workflow，請先至「ComfyUI 工作流」頁面新增。');
      return;
    }
    setComfyBusyId(id);
    setError('');
    setNotice('');
    try {
      const dims =
        tab === 'character'
          ? { width: 832, height: 1216 }
          : tab === 'prop'
            ? { width: 1024, height: 1024 }
            : project.aspectRatio === '9:16'
              ? { width: 768, height: 1344 }
              : { width: 1216, height: 832 };

      const patched = buildPatchedComfyWorkflow(
        wf,
        {},
        {
          prompt: visualPrompt,
          negative_prompt: negativePrompt,
          seed: Math.floor(Math.random() * 99999999),
          width: dims.width,
          height: dims.height,
        }
      );

      const runRes = await postJson<{ ok: boolean; result: { prompt_id?: string } }>(
        '/api/comfyui/run',
        {
          serverUrl: settings.comfyServerUrl,
          workflow: patched,
        }
      );

      setNotice(
        `已派發「${name}」至外部 ComfyUI（Prompt ID: ${runRes.result?.prompt_id || 'ok'}），可於「ComfyUI 工作流」頁檢視佇列與下載結果。`
      );
    } catch (err) {
      setError(
        `無法連線外部 ComfyUI（${settings.comfyServerUrl}）：${
          err instanceof Error ? err.message : '請確認本機服務已啟動'
        }`
      );
    } finally {
      setComfyBusyId(null);
    }
  };

  const triggerUpload = (kind: BibleTab, id: string) => {
    uploadTargetRef.current = { kind, id };
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = uploadTargetRef.current;
    if (!file || !target) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      onUpdateProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        characters:
          target.kind === 'character'
            ? prev.characters.map((c) =>
                c.id === target.id ? { ...c, referenceImageUrl: dataUrl } : c
              )
            : prev.characters,
        locations:
          target.kind === 'location'
            ? prev.locations.map((l) =>
                l.id === target.id ? { ...l, referenceImageUrl: dataUrl } : l
              )
            : prev.locations,
        props:
          target.kind === 'prop'
            ? prev.props.map((p) =>
                p.id === target.id ? { ...p, referenceImageUrl: dataUrl } : p
              )
            : prev.props,
      }));
      await onAddAsset({
        id: `asset_${Date.now()}`,
        projectId: project.id,
        kind: target.kind,
        name: file.name,
        mimeType: file.type || 'image/png',
        sizeBytes: file.size,
        dataUrl,
        tags: [target.kind === 'character' ? '角色參考' : target.kind === 'location' ? '場地' : '道具'],
        linkedEntityId: target.id,
        source: 'upload',
        createdAt: new Date().toISOString(),
      });
      setNotice(`已上傳並綁定「${file.name}」至設定聖經與資產庫。`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const addItem = () => {
    const nowId = `${tab}_${Date.now()}`;
    onUpdateProject((prev) => {
      if (tab === 'character') {
        const next: CharacterProfile = {
          id: nowId,
          name: '新角色',
          role: '關鍵配角',
          age: '28',
          appearance: '',
          outfit: '',
          personality: '',
          voicePersona: '',
          suggestedVoice: 'Kore',
          visualPrompt: '',
          negativePrompt: 'lowres, blurry, watermark, text',
        };
        return { ...prev, characters: [...prev.characters, next] };
      }
      if (tab === 'location') {
        const next: LocationProfile = {
          id: nowId,
          name: '新場地',
          timeOfDay: '夜晚',
          mood: '',
          description: '',
          visualPrompt: '',
          negativePrompt: 'lowres, blurry, watermark, text',
        };
        return { ...prev, locations: [...prev.locations, next] };
      }
      const next: PropProfile = {
        id: nowId,
        name: '新道具',
        significance: '',
        material: '',
        visualPrompt: '',
        negativePrompt: 'lowres, blurry, watermark, text',
      };
      return { ...prev, props: [...prev.props, next] };
    });
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-4">
        <div className="flex items-center gap-1 rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
          {[
            { id: 'character', label: `角色 (${project.characters.length})` },
            { id: 'location', label: `場地 (${project.locations.length})` },
            { id: 'prop', label: `道具 (${project.props.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as BibleTab)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                tab === item.id
                  ? 'bg-slate-200/80 dark:bg-[#1E2430] text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExtractFromScript}
            disabled={extracting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5A93B]/60 bg-[#E5A93B]/14 px-3.5 py-2 text-xs font-medium text-[#784F00] transition-colors hover:bg-[#E5A93B]/25 disabled:opacity-50 dark:text-[#FCE7B2] whitespace-nowrap shrink-0"
          >
            {extracting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{extracting ? '從劇本提取中…' : '從劇本提取設定'}</span>
          </button>
          <button
            type="button"
            onClick={handleEnrichPrompts}
            disabled={enriching || activeTabCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-3.5 py-2 text-xs text-slate-800 dark:text-slate-200 transition-colors hover:border-[#E5A93B]/50 hover:text-[#9A6700] dark:hover:text-[#E5A93B] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {enriching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            <span>AI 批次優化提示詞</span>
          </button>
          <button
            type="button"
            onClick={addItem}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3.5 py-2 text-xs font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新增{tab === 'character' ? '角色' : tab === 'location' ? '場地' : '道具'}</span>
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

      {/* Empty state for script-first workflow */}
      {activeTabCount === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/12 bg-white/70 dark:bg-[#12161D]/60 px-6 py-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            尚未建立任何{tab === 'character' ? '角色' : tab === 'location' ? '場地' : '道具'}設定
          </p>
          <p className="mx-auto max-w-md text-xs text-slate-600 dark:text-slate-400">
            可直接依據「劇本與分鏡」中的劇情、對白與鏡頭自動提取角色、場地與關鍵道具，並產生 ComfyUI 英文提示詞（不會覆蓋既有參考圖）。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleExtractFromScript}
              disabled={extracting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] disabled:opacity-50"
            >
              {extracting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{extracting ? '從劇本提取中…' : '從劇本自動提取全部設定'}</span>
            </button>
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-4 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/6"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>手動新增</span>
            </button>
          </div>
        </div>
      )}

      {/* Characters */}
      {tab === 'character' && project.characters.length > 0 && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {project.characters.map((char) => (
            <article
              key={char.id}
              className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-4 sm:grid-cols-12"
            >
              <div className="flex flex-col gap-2 sm:col-span-4">
                <MediaThumb
                  src={char.referenceImageUrl}
                  alt={char.name}
                  kind="character"
                  label="上傳或 ComfyUI 生圖"
                  className="aspect-[3/4] w-full rounded-lg border border-slate-200/80 dark:border-white/6"
                />
                <button
                  type="button"
                  onClick={() => triggerUpload('character', char.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300/80 dark:border-white/10 py-1.5 text-xs text-slate-700 dark:text-slate-300 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>上傳參考圖</span>
                </button>
                <button
                  type="button"
                  disabled={comfyBusyId === char.id}
                  onClick={() =>
                    handleComfyGenerate(
                      char.id,
                      char.name,
                      char.visualPrompt,
                      char.negativePrompt
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900/8 dark:bg-white/8 py-1.5 text-xs text-[#784F00] dark:text-[#FDECC4] transition-colors hover:bg-[#E5A93B]/25 disabled:opacity-50"
                >
                  {comfyBusyId === char.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  <span>ComfyUI 生圖</span>
                </button>
              </div>
              <div className="space-y-2.5 sm:col-span-8">
                <div className="flex items-center gap-2">
                  <input
                    value={char.name}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        characters: prev.characters.map((c) =>
                          c.id === char.id ? { ...c, name: e.target.value } : c
                        ),
                      }))
                    }
                    className="flex-1 rounded-md border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        characters: prev.characters.filter((c) => c.id !== char.id),
                      }))
                    }
                    className="rounded p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                    title="刪除角色"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={char.role}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        characters: prev.characters.map((c) =>
                          c.id === char.id ? { ...c, role: e.target.value } : c
                        ),
                      }))
                    }
                    placeholder="定位"
                    className="col-span-2 rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                  />
                  <input
                    value={char.age}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        characters: prev.characters.map((c) =>
                          c.id === char.id ? { ...c, age: e.target.value } : c
                        ),
                      }))
                    }
                    placeholder="年齡"
                    className="rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
                <select
                  value={char.suggestedVoice}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      characters: prev.characters.map((c) =>
                        c.id === char.id ? { ...c, suggestedVoice: e.target.value as VoiceName } : c
                      ),
                    }))
                  }
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      配音聲線：{v.label} — {v.desc}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={char.appearance}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      characters: prev.characters.map((c) =>
                        c.id === char.id ? { ...c, appearance: e.target.value } : c
                      ),
                    }))
                  }
                  placeholder="外型特徵與氣質…"
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={char.outfit}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      characters: prev.characters.map((c) =>
                        c.id === char.id ? { ...c, outfit: e.target.value } : c
                      ),
                    }))
                  }
                  placeholder="標誌服裝造型…"
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                />
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">ComfyUI 英文 Prompt</label>
                  <textarea
                    rows={3}
                    value={char.visualPrompt}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        characters: prev.characters.map((c) =>
                          c.id === char.id ? { ...c, visualPrompt: e.target.value } : c
                        ),
                      }))
                    }
                    className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Locations */}
      {tab === 'location' && project.locations.length > 0 && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {project.locations.map((loc) => (
            <article
              key={loc.id}
              className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]"
            >
              <MediaThumb
                src={loc.referenceImageUrl}
                alt={loc.name}
                kind="location"
                className="aspect-[16/9] w-full"
              />
              <div className="space-y-3 p-4">
                <div className="flex items-center gap-2">
                  <input
                    value={loc.name}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        locations: prev.locations.map((l) =>
                          l.id === loc.id ? { ...l, name: e.target.value } : l
                        ),
                      }))
                    }
                    className="flex-1 rounded-md border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => triggerUpload('location', loc.id)}
                    className="rounded-md border border-slate-300/80 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/6"
                  >
                    上傳
                  </button>
                  <button
                    type="button"
                    disabled={comfyBusyId === loc.id}
                    onClick={() =>
                      handleComfyGenerate(loc.id, loc.name, loc.visualPrompt, loc.negativePrompt)
                    }
                    className="rounded-md bg-slate-900/8 dark:bg-white/8 px-2.5 py-1.5 text-xs text-[#784F00] dark:text-[#FDECC4] hover:bg-[#E5A93B]/25"
                  >
                    {comfyBusyId === loc.id ? '派發中…' : 'ComfyUI'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        locations: prev.locations.filter((l) => l.id !== loc.id),
                      }))
                    }
                    className="rounded p-1.5 text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={loc.timeOfDay}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        locations: prev.locations.map((l) =>
                          l.id === loc.id ? { ...l, timeOfDay: e.target.value } : l
                        ),
                      }))
                    }
                    placeholder="時段"
                    className="rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                  />
                  <input
                    value={loc.mood}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        locations: prev.locations.map((l) =>
                          l.id === loc.id ? { ...l, mood: e.target.value } : l
                        ),
                      }))
                    }
                    placeholder="氛圍關鍵字"
                    className="rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                  />
                </div>
                <textarea
                  rows={2}
                  value={loc.description}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      locations: prev.locations.map((l) =>
                        l.id === loc.id ? { ...l, description: e.target.value } : l
                      ),
                    }))
                  }
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={loc.visualPrompt}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      locations: prev.locations.map((l) =>
                        l.id === loc.id ? { ...l, visualPrompt: e.target.value } : l
                      ),
                    }))
                  }
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 focus:border-[#E5A93B] focus:outline-none"
                />
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Props */}
      {tab === 'prop' && project.props.length > 0 && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {project.props.map((prop) => (
            <article
              key={prop.id}
              className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]"
            >
              <MediaThumb
                src={prop.referenceImageUrl}
                alt={prop.name}
                kind="prop"
                className="aspect-square w-full"
              />
              <div className="space-y-2.5 p-4">
                <div className="flex items-center gap-2">
                  <input
                    value={prop.name}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        props: prev.props.map((p) =>
                          p.id === prop.id ? { ...p, name: e.target.value } : p
                        ),
                      }))
                    }
                    className="flex-1 rounded-md border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        props: prev.props.filter((p) => p.id !== prop.id),
                      }))
                    }
                    className="rounded p-1.5 text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  value={prop.material}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      props: prev.props.map((p) =>
                        p.id === prop.id ? { ...p, material: e.target.value } : p
                      ),
                    }))
                  }
                  placeholder="材質細節"
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={prop.significance}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      props: prev.props.map((p) =>
                        p.id === prop.id ? { ...p, significance: e.target.value } : p
                      ),
                    }))
                  }
                  placeholder="劇情用途與象徵…"
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={prop.visualPrompt}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      props: prev.props.map((p) =>
                        p.id === prop.id ? { ...p, visualPrompt: e.target.value } : p
                      ),
                    }))
                  }
                  className="w-full rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 focus:border-[#E5A93B] focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => triggerUpload('prop', prop.id)}
                    className="flex-1 rounded-md border border-slate-300/80 dark:border-white/10 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-900/6 dark:hover:bg-white/6"
                  >
                    上傳參考圖
                  </button>
                  <button
                    type="button"
                    disabled={comfyBusyId === prop.id}
                    onClick={() =>
                      handleComfyGenerate(
                        prop.id,
                        prop.name,
                        prop.visualPrompt,
                        prop.negativePrompt
                      )
                    }
                    className="flex-1 rounded-md bg-slate-900/8 dark:bg-white/8 py-1.5 text-xs text-[#784F00] dark:text-[#FDECC4] hover:bg-[#E5A93B]/25"
                  >
                    {comfyBusyId === prop.id ? '派發中…' : 'ComfyUI 生圖'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
