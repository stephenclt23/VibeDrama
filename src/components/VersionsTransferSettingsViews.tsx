import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  History,
  Loader2,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  type AIProviderSettings,
  type DramaProject,
  type LanguageCode,
  type ProjectVersion,
} from '../types';
import { buildApiConfig, postJson } from '../lib/api';
import type { ThemeMode } from '../lib/storage';
import {
  generateProjectMarkdown,
  generateSrt,
  generateVtt,
  triggerDownload,
} from '../lib/exporters';
import { buildVersion, computeSnapshotStats } from '../lib/seed';

/* ---------- Version Control View (#11) ---------- */
interface VersionsViewProps {
  project: DramaProject;
  onCreateVersion: (label: string, note: string, branch: string) => void;
  onRestoreVersion: (version: ProjectVersion) => void;
}

export function VersionsView({
  project,
  onCreateVersion,
  onRestoreVersion,
}: VersionsViewProps) {
  const [label, setLabel] = useState('');
  const [branch, setBranch] = useState('main');
  const [note, setNote] = useState('');
  const [compareId, setCompareId] = useState<string>(project.versions[0]?.id || '');

  const currentStats = computeSnapshotStats(project);
  const compared = project.versions.find((v) => v.id === compareId) || project.versions[0];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const vLabel = label.trim() || `v1.${project.versions.length} 手動快照`;
    onCreateVersion(vLabel, note.trim() || '手動建立版本紀錄', branch.trim() || 'main');
    setLabel('');
    setNote('');
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5 md:grid-cols-12"
      >
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="版本標籤（例如 v1.2 第二集定稿）"
          className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 md:col-span-3 focus:border-[#E5A93B] focus:outline-none"
        />
        <input
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          placeholder="分支名稱（main / 懸疑結局版）"
          className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 md:col-span-2 focus:border-[#E5A93B] focus:outline-none"
        />
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="修訂說明…"
          className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 md:col-span-5 focus:border-[#E5A93B] focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-sm font-semibold text-[#111215] hover:bg-[#F0BC55] md:col-span-2 whitespace-nowrap"
        >
          <GitBranch className="h-4 w-4" />
          <span>建立版本</span>
        </button>
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="divide-y divide-slate-200 dark:divide-white/6 overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] lg:col-span-7">
          {project.versions.map((ver) => (
            <div
              key={ver.id}
              className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors ${
                compared?.id === ver.id ? 'bg-slate-900/[0.03] dark:bg-white/[0.03]' : 'hover:bg-white/[0.02]'
              }`}
            >
              <button
                type="button"
                onClick={() => setCompareId(ver.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-2 text-sm">
                  <History className="h-3.5 w-3.5 text-[#9A6700] dark:text-[#E5A93B]" />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{ver.label}</span>
                  <span className="font-mono text-[11px] text-slate-500">{ver.branch}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{ver.note}</p>
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  {new Date(ver.createdAt).toLocaleString('zh-TW')} · {ver.stats.episodes} 集 ·{' '}
                  {ver.stats.shots} 鏡 · {ver.stats.characters} 角色
                </p>
              </button>
              <button
                type="button"
                onClick={() => onRestoreVersion(ver)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 hover:border-[#E5A93B]/60 hover:text-[#9A6700] dark:hover:text-[#E5A93B] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>還原此版</span>
              </button>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5 lg:col-span-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">差異比較（與目前工作區）</h3>
          {compared ? (
            <div className="mt-4 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-400">
                比較對象：<span className="text-slate-800 dark:text-slate-200">{compared.label}</span>（{compared.branch}）
              </p>
              <table className="w-full border-collapse text-left tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/8 text-slate-500">
                    <th className="py-2 font-medium">項目</th>
                    <th className="py-2 text-right font-medium">選定版本</th>
                    <th className="py-2 text-right font-medium">目前工作區</th>
                    <th className="py-2 text-right font-medium">變化</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/6 text-slate-800 dark:text-slate-200">
                  {[
                    ['分集數', compared.stats.episodes, currentStats.episodes],
                    ['總分鏡數', compared.stats.shots, currentStats.shots],
                    ['角色數量', compared.stats.characters, currentStats.characters],
                    ['場地數量', compared.stats.locations, currentStats.locations],
                    ['道具數量', compared.stats.props, currentStats.props],
                    ['字幕語系', compared.stats.translatedTracks, currentStats.translatedTracks],
                  ].map(([name, oldVal, curVal]) => {
                    const delta = Number(curVal) - Number(oldVal);
                    return (
                      <tr key={String(name)}>
                        <td className="py-2 text-slate-600 dark:text-slate-400">{name}</td>
                        <td className="py-2 text-right font-mono">{oldVal}</td>
                        <td className="py-2 text-right font-mono">{curVal}</td>
                        <td
                          className={`py-2 text-right font-mono ${
                            delta > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : delta < 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-500'
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-3 text-xs text-slate-600 dark:text-slate-400">
                <div>選定版本劇名：{compared.snapshot.title}</div>
                <div className="mt-1">目前工作區劇名：{project.title}</div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">尚未有版本紀錄</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Import / Export View (#8) ---------- */
interface TransferViewProps {
  project: DramaProject;
  activeEpisodeId: string;
  settings: AIProviderSettings;
  onImportProject: (proj: DramaProject) => void;
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
}

export function TransferView({
  project,
  activeEpisodeId,
  settings,
  onImportProject,
  onUpdateProject,
}: TransferViewProps) {
  const [subLang, setSubLang] = useState<LanguageCode>(project.primaryLanguage);
  const [rawScript, setRawScript] = useState('');
  const [parsing, setParsing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  const episode = project.episodes.find((ep) => ep.id === activeEpisodeId) || project.episodes[0];

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const parsed = JSON.parse(await file.text()) as DramaProject;
      if (!parsed.title || !Array.isArray(parsed.episodes)) {
        throw new Error('JSON 格式不符，請確認是由本工作室匯出的專案包');
      }
      const hydrated: DramaProject = {
        ...parsed,
        id: `proj_imp_${Date.now()}`,
        updatedAt: new Date().toISOString(),
        versions: parsed.versions?.length
          ? parsed.versions
          : [buildVersion(parsed, 'v1.0 匯入專案', `自 ${file.name} 匯入`)],
        chatHistory: parsed.chatHistory || [],
      };
      onImportProject(hydrated);
      setNotice(`已成功匯入專案《${hydrated.title}》並切換至此工作區。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '匯入失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleAiParseScript = async () => {
    if (!rawScript.trim() || !episode) return;
    setParsing(true);
    setError('');
    setNotice('');
    try {
      const res = await postJson<{
        ok: boolean;
        data: { shots: Array<Record<string, unknown>> };
      }>('/api/ai/parse-script', {
        scriptText: rawScript,
        visualStyle: project.visualStyle,
        config: buildApiConfig(settings),
      });
      const newShots = (res.data.shots || []).map((s, idx) => ({
        id: `shot_imp_${Date.now()}_${idx}`,
        order: episode.shots.length + idx + 1,
        sceneHeading: String(s.sceneHeading || `匯入場次 ${idx + 1}`),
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
        status: 'draft' as const,
      }));
      onUpdateProject((prev) => ({
        ...prev,
        episodes: prev.episodes.map((ep) =>
          ep.id === episode.id
            ? {
                ...ep,
                scriptMarkdown: ep.scriptMarkdown
                  ? `${ep.scriptMarkdown}\n\n${rawScript}`
                  : rawScript,
                shots: [...ep.shots, ...newShots],
              }
            : ep
        ),
      }));
      setRawScript('');
      setNotice(`已解析並追加 ${newShots.length} 個分鏡至第 ${episode.episodeNumber} 集。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析失敗');
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="space-y-6">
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">匯出專案與劇本資源</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            支援完整 JSON 專案備份（含分鏡、角色、版本紀錄與字幕）、可讀 Markdown 劇本與各語系字幕檔。
          </p>
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  JSON.stringify(project, null, 2),
                  `${project.title}_專案包.json`,
                  'application/json;charset=utf-8'
                )
              }
              className="flex w-full items-center justify-between rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-3 text-xs text-slate-900 dark:text-slate-100 hover:border-[#E5A93B]/50"
            >
              <span>匯出完整專案 JSON 備份</span>
              <Download className="h-4 w-4 text-[#9A6700] dark:text-[#E5A93B]" />
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  generateProjectMarkdown(project),
                  `${project.title}_完整劇本分鏡.md`,
                  'text/markdown;charset=utf-8'
                )
              }
              className="flex w-full items-center justify-between rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-3 text-xs text-slate-900 dark:text-slate-100 hover:border-[#E5A93B]/50"
            >
              <span>匯出完整劇本與分鏡表（Markdown）</span>
              <Download className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            </button>
            {episode && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-3">
                <select
                  value={subLang}
                  onChange={(e) => setSubLang(e.target.value as LanguageCode)}
                  className="flex-1 rounded border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                >
                  {LANGUAGE_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      EP{episode.episodeNumber} · {l.label} ({l.code})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      generateSrt(episode, subLang, project.primaryLanguage),
                      `${project.title}_EP${episode.episodeNumber}_${subLang}.srt`,
                      'text/plain;charset=utf-8'
                    )
                  }
                  className="rounded border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-900/6 dark:hover:bg-white/6"
                >
                  SRT
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      generateVtt(episode, subLang, project.primaryLanguage),
                      `${project.title}_EP${episode.episodeNumber}_${subLang}.vtt`,
                      'text/vtt;charset=utf-8'
                    )
                  }
                  className="rounded border border-slate-300 dark:border-white/12 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-900/6 dark:hover:bg-white/6"
                >
                  VTT
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">匯入專案包 JSON</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            載入先前匯出的專案 JSON 檔，系統會建立為獨立專案並保留完整版本紀錄。
          </p>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportJson}
          />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400/70 dark:border-white/20 bg-[#F8F9FB] dark:bg-[#0B0D10] py-8 text-xs text-slate-800 dark:text-slate-200 transition-colors hover:border-[#E5A93B]/60 hover:text-[#9A6700] dark:hover:text-[#E5A93B]"
          >
            <Upload className="h-4 w-4" />
            <span>選擇 JSON 專案檔匯入</span>
          </button>
        </div>
      </div>

      {/* Parse Raw Script */}
      <div className="space-y-3 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          貼上純文字劇本 → AI 自動拆解為分鏡（追加至目前集數）
        </h3>
        <textarea
          rows={6}
          value={rawScript}
          onChange={(e) => setRawScript(e.target.value)}
          placeholder="貼上你的場次文字、對話劇本或小說片段，AI 將自動拆解為包含運鏡、台詞與英文 ComfyUI Prompt 的分鏡列表…"
          className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] p-3 text-sm text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
        />
        <div className="flex justify-end">
          <button
            type="button"
            disabled={parsing || !rawScript.trim()}
            onClick={handleAiParseScript}
            className="inline-flex items-center gap-2 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] disabled:opacity-45"
          >
            {parsing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{parsing ? '解析中…' : 'AI 拆解並匯入分鏡'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Custom AI API Settings View (#1) ---------- */
interface SettingsViewProps {
  settings: AIProviderSettings;
  geminiConfigured: boolean;
  customAiTokenSource: 'runtime' | 'env' | 'none';
  onCustomAiTokenSourceChange: (source: 'runtime' | 'env' | 'none') => void;
  theme: ThemeMode;
  onUpdateSettings: (patch: Partial<AIProviderSettings>) => void;
  onChangeTheme: (theme: ThemeMode) => void;
}

export function SettingsView({
  settings,
  geminiConfigured,
  customAiTokenSource,
  onCustomAiTokenSourceChange,
  theme,
  onUpdateSettings,
  onChangeTheme,
}: SettingsViewProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [tokenStatusMsg, setTokenStatusMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [timeoutSecInput, setTimeoutSecInput] = useState(() =>
    String(Math.round((settings.timeoutMs || 300000) / 1000))
  );

  const syncTokenStatus = async (): Promise<'runtime' | 'env' | 'none' | null> => {
    try {
      const r = await fetch('/api/health');
      const d = (await r.json()) as { customAiTokenSource?: 'runtime' | 'env' | 'none' };
      if (
        d.customAiTokenSource === 'runtime' ||
        d.customAiTokenSource === 'env' ||
        d.customAiTokenSource === 'none'
      ) {
        onCustomAiTokenSourceChange(d.customAiTokenSource);
        return d.customAiTokenSource;
      }
    } catch {
      // ignore transient network check errors
    }
    return null;
  };

  useEffect(() => {
    syncTokenStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTimeoutSecInput(String(Math.round((settings.timeoutMs || 300000) / 1000)));
  }, [settings.timeoutMs]);

  const applyTimeoutSec = (sec: number) => {
    const clamped = Math.min(1800, Math.max(5, Math.round(sec)));
    setTimeoutSecInput(String(clamped));
    onUpdateSettings({ timeoutMs: clamped * 1000 });
  };

  const commitTimeoutInput = () => {
    const parsed = Number(timeoutSecInput.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setTimeoutSecInput(String(Math.round((settings.timeoutMs || 300000) / 1000)));
      return;
    }
    applyTimeoutSec(parsed);
  };

  const saveTokenToServer = async (rawToken: string) => {
    const res = await postJson<{
      ok: boolean;
      customAiTokenSource: 'runtime' | 'env' | 'none';
    }>('/api/settings/custom-ai-token', { token: rawToken });
    onCustomAiTokenSourceChange(res.customAiTokenSource);
    setTokenInput('');
    setShowToken(false);
  };

  const handleSaveToken = async () => {
    if (!tokenInput.trim() || savingToken) return;
    setSavingToken(true);
    setTokenStatusMsg(null);
    try {
      await saveTokenToServer(tokenInput.trim());
      setTokenStatusMsg({
        ok: true,
        msg: '已安全儲存至伺服器記憶體，重新整理頁面不會遺失。',
      });
    } catch (err) {
      setTokenStatusMsg({
        ok: false,
        msg: err instanceof Error ? err.message : '儲存 Token 失敗',
      });
    } finally {
      setSavingToken(false);
    }
  };

  const handleClearToken = async () => {
    setTokenInput('');
    setShowToken(false);
    if (customAiTokenSource !== 'runtime' || savingToken) return;
    setSavingToken(true);
    setTokenStatusMsg(null);
    try {
      const resp = await fetch('/api/settings/custom-ai-token', { method: 'DELETE' });
      const data = (await resp.json().catch(() => ({}))) as {
        customAiTokenSource?: 'runtime' | 'env' | 'none';
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `清除失敗 (HTTP ${resp.status})`);
      }
      onCustomAiTokenSourceChange(data.customAiTokenSource || 'none');
      setTokenStatusMsg({
        ok: true,
        msg:
          data.customAiTokenSource === 'env'
            ? '已清除介面輸入的 Token，目前改回使用伺服器 .env Token。'
            : '已清除伺服器暫存的 Token。',
      });
    } catch (err) {
      setTokenStatusMsg({
        ok: false,
        msg: err instanceof Error ? err.message : '清除 Token 失敗',
      });
    } finally {
      setSavingToken(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (settings.provider !== 'gemini' && tokenInput.trim()) {
        await saveTokenToServer(tokenInput.trim());
        setTokenStatusMsg({
          ok: true,
          msg: '已自動儲存至伺服器記憶體，重新整理頁面不會遺失。',
        });
      }
      const res = await postJson<{
        ok: boolean;
        latencyMs?: number;
        provider?: string;
        model?: string;
        error?: string;
      }>('/api/ai/test', { config: buildApiConfig(settings) });
      setTestResult({
        ok: true,
        msg: `連線成功：${res.provider} / ${res.model}（延遲 ${res.latencyMs}ms）`,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '測試失敗';
      const latestSource = await syncTokenStatus();
      const isAuthErr =
        rawMsg.includes('(401)') ||
        rawMsg.toLowerCase().includes('authentication_error') ||
        rawMsg.toLowerCase().includes('missing or wrong api key');
      const hint =
        isAuthErr && settings.provider !== 'gemini'
          ? latestSource === 'none'
            ? '（伺服器目前沒有已儲存的 Token，可能因重啟而清除；請重新輸入 Token 並點擊「儲存」，或設於 .env 的 CUSTOM_AI_API_TOKEN。）'
            : '（請確認 Token 是否正確，或重新輸入後點擊「儲存」。）'
          : '';
      setTestResult({
        ok: false,
        msg: `${rawMsg}${hint}`,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">外觀主題</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            可隨時切換淺色或深色介面，也可點擊右上角快速切換按鈕；偏好設定會自動儲存於瀏覽器。
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 max-w-md">
          {[
            { id: 'light' as const, label: '淺色模式', desc: '明亮俐落的日間工作台', Icon: Sun },
            { id: 'dark' as const, label: '深色模式', desc: '低眩光的影視暗房介面', Icon: Moon },
          ].map(({ id, label, desc, Icon }) => {
            const active = theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTheme(id)}
                className={`rounded-lg border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-[#E5A93B]/70 bg-[#E5A93B]/14'
                    : 'border-slate-200 bg-[#F8F9FB] hover:border-slate-300 dark:border-white/8 dark:bg-[#0B0D10] dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5 text-[#9A6700] dark:text-[#E5A93B]" />
                    {label}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 text-[#9A6700] dark:text-[#E5A93B]" />}
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">自訂 AI API 與服務設定</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            支援切換內建 Gemini 服務、任何 OpenAI 相容端點或本機 Ollama；所有連線皆由後端代理轉發。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { id: 'gemini', title: '內建 Gemini', desc: '使用伺服器自動託管金鑰' },
            { id: 'openai-compatible', title: 'OpenAI 相容端點', desc: '自訂 Base URL 與模型' },
            { id: 'ollama', title: '本地 Ollama', desc: '連線本機開源語言模型' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onUpdateSettings({
                  provider: opt.id as AIProviderSettings['provider'],
                  model:
                    opt.id === 'gemini'
                      ? 'gemini-helium'
                      : opt.id === 'ollama'
                        ? 'qwen2.5:14b'
                        : settings.model,
                  baseUrl:
                    opt.id === 'ollama' && !settings.baseUrl
                      ? 'http://127.0.0.1:11434/v1'
                      : settings.baseUrl,
                })
              }
              className={`rounded-lg border p-3.5 text-left transition-colors ${
                settings.provider === opt.id
                  ? 'border-[#E5A93B]/60 bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10'
                  : 'border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] hover:border-slate-400/80 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span>{opt.title}</span>
                {settings.provider === opt.id && <Check className="h-3.5 w-3.5 text-[#9A6700] dark:text-[#E5A93B]" />}
              </div>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{opt.desc}</p>
            </button>
          ))}
        </div>

        {settings.provider === 'gemini' ? (
          <div className="space-y-4 border-t border-slate-200/80 dark:border-white/6 pt-4">
            <div className="rounded-lg border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#0B0D10] px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
              內建 Gemini 服務狀態：
              <span className="ml-1 font-medium text-slate-900 dark:text-slate-100">
                {geminiConfigured ? '已由平台環境自動掛載' : '尚未偵測到伺服器端設定'}
              </span>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">文字／編劇模型</label>
              <select
                value={settings.model}
                onChange={(e) => onUpdateSettings({ model: e.target.value })}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="gemini-helium">gemini-helium（預設・劇本分鏡／對話／翻譯）</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite（輕量高速）</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-4 border-t border-slate-200/80 dark:border-white/6 pt-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs text-slate-600 dark:text-slate-400">
                  Bearer Token（選填・儲存於伺服器記憶體）
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {customAiTokenSource === 'runtime'
                    ? '已儲存（重新整理不會遺失）'
                    : customAiTokenSource === 'env'
                      ? '使用伺服器 .env Token'
                      : '未設定 Token'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <div className="relative flex flex-1 items-center min-w-[200px]">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={
                      customAiTokenSource === 'runtime'
                        ? '已設定 Token（輸入新值可覆蓋）'
                        : 'sk-... 或自訂閘道 Token（自動附加 Authorization: Bearer）'
                    }
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] py-2 pl-3 pr-10 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    aria-label={showToken ? '隱藏 Token' : '顯示 Token'}
                    title={showToken ? '隱藏 Token' : '顯示 Token'}
                    className="absolute right-2 rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                  >
                    {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleSaveToken}
                  disabled={!tokenInput.trim() || savingToken}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3 py-2 text-xs font-semibold text-[#111215] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                >
                  {savingToken ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  儲存
                </button>
                {(tokenInput || customAiTokenSource === 'runtime') && (
                  <button
                    type="button"
                    onClick={handleClearToken}
                    disabled={savingToken}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-400/70 hover:text-rose-600 dark:hover:text-rose-300 disabled:opacity-40 whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" />
                    清除
                  </button>
                )}
              </div>
              {tokenStatusMsg && (
                <p
                  className={`mt-1.5 text-[11px] ${
                    tokenStatusMsg.ok
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {tokenStatusMsg.msg}
                </p>
              )}
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Token 僅暫存於伺服器記憶體，不會寫入瀏覽器本地儲存，重新整理頁面後仍有效；若需重啟伺服器或 Docker 容器後仍保留，請設於 <code className="font-mono">CUSTOM_AI_API_TOKEN</code>。
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                Base URL（含版本路徑，如 /v1）
              </label>
              <input
                value={settings.baseUrl}
                onChange={(e) => onUpdateSettings({ baseUrl: e.target.value })}
                placeholder="https://your-gateway.example.com/v1 或 http://127.0.0.1:11434/v1"
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">模型名稱 (Model ID)</label>
              <input
                value={settings.model}
                onChange={(e) => onUpdateSettings({ model: e.target.value })}
                placeholder="例如 qwen2.5:14b / deepseek-chat / gpt-4o-mini"
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                自訂請求標頭（JSON，選填）
              </label>
              <textarea
                rows={3}
                value={settings.customHeadersJson}
                onChange={(e) => onUpdateSettings({ customHeadersJson: e.target.value })}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 border-t border-slate-200/80 dark:border-white/6 pt-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">配音模型 (TTS)</label>
            <select
              value={settings.ttsModel}
              onChange={(e) =>
                onUpdateSettings({
                  ttsModel: e.target.value as AIProviderSettings['ttsModel'],
                })
              }
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="gemini-3.8-flash-lite-tts">gemini-3.8-flash-lite-tts（多語配音預設）</option>
              <option value="gemini-3.8-flash-tts">gemini-3.8-flash-tts（戲劇對話高表現力）</option>
            </select>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                閒置逾時上限（秒，5–1800）
              </label>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {Math.round((settings.timeoutMs || 300000) / 1000)}s
              </span>
            </div>
            <input
              type="number"
              min={5}
              max={1800}
              step={30}
              value={timeoutSecInput}
              onChange={(e) => {
                const raw = e.target.value;
                setTimeoutSecInput(raw);
                const parsed = Number(raw);
                if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 5 && parsed <= 1800) {
                  onUpdateSettings({ timeoutMs: Math.round(parsed) * 1000 });
                }
              }}
              onBlur={commitTimeoutInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              className="w-full rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:border-[#E5A93B] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[60, 180, 300, 600, 900, 1800].map((sec) => {
                const active = Math.round((settings.timeoutMs || 300000) / 1000) === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => applyTimeoutSec(sec)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors tabular-nums ${
                      active
                        ? 'border-[#E5A93B]/70 bg-[#E5A93B]/15 text-[#9A6700] dark:text-[#E5A93B]'
                        : 'border-slate-200 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] text-slate-600 dark:text-slate-400 hover:border-slate-400/80 dark:hover:border-white/25 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              已啟用串流接收：只要本地模型持續輸出 Token，計時器會自動重置，不易因總生成時間較長而逾時。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-white/6 pt-4">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] disabled:opacity-45"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>測試 API 連線</span>
          </button>
          <span className="text-[11px] text-slate-500">設定自動儲存於本機瀏覽器</span>
        </div>

        {testResult && (
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs ${
              testResult.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-200'
            }`}
          >
            {testResult.msg}
          </div>
        )}
      </div>
    </div>
  );
}
