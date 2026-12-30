import { useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  type DramaProject,
  type ProjectStatus,
  type StudioView,
} from '../types';
import { buildVersion } from '../lib/seed';
import { triggerDownload } from '../lib/exporters';
import { MediaThumb } from './MediaThumb';

interface ProjectsHubViewProps {
  projects: DramaProject[];
  activeProjectId: string;
  onOpenProject: (id: string, targetView?: StudioView) => void;
  onCreateProject: (newProj: DramaProject) => void;
  onOpenNewProjectEntry: () => void;
  onDuplicateProject: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: '製作中',
  draft: '企劃草稿',
  finalized: '已定稿',
  archived: '已封存',
};

const STATUS_TEXT_CLASS: Record<ProjectStatus, string> = {
  active: 'text-[#9A6700] dark:text-[#E5A93B]',
  draft: 'text-slate-700 dark:text-slate-300',
  finalized: 'text-emerald-700 dark:text-emerald-400',
  archived: 'text-slate-500',
};

export function ProjectsHubView({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateProject,
  onOpenNewProjectEntry,
  onDuplicateProject,
  onToggleArchive,
  onDeleteProject,
}: ProjectsHubViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | 'all_active' | 'all'>('all_active');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'episodes'>('updated');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  const filtered = projects
    .filter((p) => {
      const st = p.status || 'active';
      if (statusFilter === 'all_active' && st === 'archived') return false;
      if (statusFilter !== 'all' && statusFilter !== 'all_active' && st !== statusFilter) {
        return false;
      }
      if (categoryFilter !== 'all' && (p.category || '其他專案') !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          p.title,
          p.logline,
          p.visualStyle,
          p.worldBackground,
          p.category || '',
          ...(p.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title, 'zh-Hant');
      if (sortBy === 'episodes') return b.episodeCount - a.episodeCount;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

  const activeCount = projects.filter((p) => (p.status || 'active') === 'active').length;
  const draftCount = projects.filter((p) => p.status === 'draft').length;
  const archivedCount = projects.filter((p) => p.status === 'archived').length;
  const totalShotsAcrossStudio = projects.reduce(
    (sum, p) => sum + p.episodes.reduce((es, ep) => es + ep.shots.length, 0),
    0
  );

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        category: parsed.category || '懸疑短劇',
        tags: parsed.tags || [],
        updatedAt: new Date().toISOString(),
        versions: parsed.versions?.length
          ? parsed.versions
          : [buildVersion(parsed, 'v1.0 匯入專案', `自 ${file.name} 匯入`)],
        chatHistory: parsed.chatHistory || [],
      };
      onCreateProject(hydrated);
      onOpenProject(hydrated.id, 'overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : '匯入專案失敗');
    } finally {
      e.target.value = '';
    }
  };

  const existingCategories = Array.from(
    new Set(projects.map((p) => p.category || '其他專案'))
  );

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            創作專案工作室
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            集中管理多部短劇與影視企劃；各專案的劇本、分鏡、角色與版本完全獨立，ComfyUI 工作流與 AI API 設定全工作室共用。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/12 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>匯入 JSON</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewProjectEntry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#111215] transition-colors hover:bg-[#F0BC55] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>建立新專案</span>
          </button>
        </div>
      </div>

      {/* Studio Summary Strip */}
      <div className="grid grid-cols-2 gap-4 border-y border-slate-200 dark:border-white/8 py-5 sm:grid-cols-4">
        <div>
          <div className="text-xs text-slate-600 dark:text-slate-400">全部專案</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {projects.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-600 dark:text-slate-400">製作中</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#9A6700] dark:text-[#E5A93B] tabular-nums">
            {activeCount}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-600 dark:text-slate-400">草稿／封存</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
            {draftCount} / {archivedCount}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-600 dark:text-slate-400">累積分鏡數</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalShotsAcrossStudio}
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-white dark:bg-[#12161D] p-1">
          {[
            { id: 'all_active', label: '未封存' },
            { id: 'active', label: '製作中' },
            { id: 'draft', label: '草稿' },
            { id: 'finalized', label: '已定稿' },
            { id: 'archived', label: '已封存' },
            { id: 'all', label: '全部' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id as typeof statusFilter)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === opt.id
                  ? 'bg-white shadow-sm dark:bg-[#202734] dark:shadow-none text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋劇名、標籤、背景…"
              className="w-52 rounded-lg border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
          >
            <option value="all">所有類型</option>
            {existingCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-white dark:bg-[#12161D] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
          >
            <option value="updated">最近編輯</option>
            <option value="title">劇名排序</option>
            <option value="episodes">集數多到少</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Projects Grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] py-16 text-center">
          <p className="text-sm text-slate-700 dark:text-slate-300">找不到符合篩選條件的專案</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setCategoryFilter('all');
            }}
            className="text-xs text-[#9A6700] dark:text-[#E5A93B] hover:underline"
          >
            重設篩選條件
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((proj) => {
            const st = proj.status || 'active';
            const isCurrent = proj.id === activeProjectId;
            const shotCount = proj.episodes.reduce((s, ep) => s + ep.shots.length, 0);
            const coverSrc =
              proj.coverImageUrl ||
              proj.locations.find((l) => l.referenceImageUrl)?.referenceImageUrl ||
              proj.characters.find((c) => c.referenceImageUrl)?.referenceImageUrl;

            return (
              <article
                key={proj.id}
                className={`flex flex-col overflow-hidden rounded-xl border bg-white dark:bg-[#12161D] transition-colors ${
                  isCurrent
                    ? 'border-[#E5A93B]/55'
                    : 'border-slate-200 dark:border-white/8 hover:border-slate-300 dark:hover:border-white/18'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(proj.id, 'overview')}
                  className="group relative aspect-[16/9] w-full overflow-hidden text-left"
                >
                  {coverSrc ? (
                    <MediaThumb
                      src={coverSrc}
                      alt={proj.title}
                      kind="location"
                      className="h-full w-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#19202B] via-[#12161D] to-[#0B0D10] p-5">
                      <div className="font-mono text-[11px] text-slate-300">
                        {proj.aspectRatio} · {proj.category || '短劇專案'}
                      </div>
                      <div>
                        <div className="text-lg font-semibold tracking-tight text-white">
                          {proj.title}
                        </div>
                        <div className="mt-1 text-xs text-slate-300">{proj.visualStyle}</div>
                      </div>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D10]/85 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs">
                    <span className={`font-medium ${st === 'archived' ? 'text-slate-400' : st === 'finalized' ? 'text-emerald-300' : st === 'draft' ? 'text-slate-200' : 'text-[#E5A93B]'}`}>
                      {STATUS_LABELS[st]}
                      {isCurrent ? ' · 編輯中' : ''}
                    </span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {proj.aspectRatio}
                    </span>
                  </div>
                </button>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id, 'overview')}
                      className="text-left"
                    >
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 transition-colors hover:text-[#784F00] dark:hover:text-[#FCE7B2]">
                        {proj.title}
                      </h2>
                    </button>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {proj.category || '懸疑短劇'} · {proj.visualStyle}
                    </p>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300/90">
                      {proj.logline}
                    </p>
                    <p className="pt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                      {proj.episodes.length}/{proj.episodeCount} 集 · {shotCount} 鏡 ·{' '}
                      {proj.characters.length} 角色 · v{proj.versions.length}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-white/6 pt-3">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id, 'script')}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-900/8 dark:bg-white/8 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 transition-colors hover:bg-[#E5A93B] hover:text-[#111215]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>開啟製作</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(proj.id)}
                        title="複製專案"
                        className="rounded p-1.5 text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            JSON.stringify(proj, null, 2),
                            `${proj.title}_專案包.json`,
                            'application/json;charset=utf-8'
                          )
                        }
                        title="匯出 JSON"
                        className="rounded p-1.5 text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleArchive(proj.id)}
                        title={st === 'archived' ? '取消封存' : '封存專案'}
                        className="rounded p-1.5 text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        {st === 'archived' ? (
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {projects.length > 1 && (
                        <>
                          {confirmDeleteId === proj.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProject(proj.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded bg-red-500/20 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-500/30"
                            >
                              確認刪除
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(proj.id)}
                              title="刪除專案"
                              className="rounded p-1.5 text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
