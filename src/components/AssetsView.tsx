import { useRef, useState } from 'react';
import { Download, Film, Music, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import type { AssetKind, DramaProject, MediaAsset } from '../types';
import { formatFileSize, triggerDataUrlDownload } from '../lib/exporters';
import { estimateBytes } from '../lib/storage';
import { MediaThumb } from './MediaThumb';

interface AssetsViewProps {
  project: DramaProject;
  allProjects: DramaProject[];
  assets: MediaAsset[];
  allAssets: MediaAsset[];
  onAddAsset: (asset: MediaAsset) => Promise<void>;
  onDeleteAsset: (id: string) => Promise<void>;
  onUpdateProject: (updater: (prev: DramaProject) => DramaProject) => void;
}

const FILTER_OPTIONS: Array<{ id: AssetKind | 'all'; label: string }> = [
  { id: 'all', label: '全部資產' },
  { id: 'character', label: '角色參考' },
  { id: 'location', label: '場地' },
  { id: 'prop', label: '道具' },
  { id: 'audio', label: '音軌／配音' },
  { id: 'video', label: '短劇影片' },
];

export function AssetsView({
  project,
  allProjects,
  assets,
  allAssets,
  onAddAsset,
  onDeleteAsset,
  onUpdateProject,
}: AssetsViewProps) {
  const [scope, setScope] = useState<'project' | 'studio'>('project');
  const [filter, setFilter] = useState<AssetKind | 'all'>('all');
  const [search, setSearch] = useState('');
  const [uploadKind, setUploadKind] = useState<AssetKind>('character');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const sourceList = scope === 'studio' ? allAssets : assets;
  const visible = sourceList.filter((a) => {
    if (filter !== 'all' && a.kind !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.name.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const getProjectTitle = (projectId: string) =>
    allProjects.find((p) => p.id === projectId)?.title || '未知專案';

  const handleCopyToCurrent = async (asset: MediaAsset) => {
    const copied: MediaAsset = {
      ...asset,
      id: `asset_cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      projectId: project.id,
      linkedEntityId: undefined,
      createdAt: new Date().toISOString(),
    };
    await onAddAsset(copied);
    setNotice(`已將「${asset.name}」複製至目前專案《${project.title}》。`);
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files)) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      if (!dataUrl) continue;
      let kind: AssetKind = uploadKind;
      if (file.type.startsWith('audio/')) kind = 'audio';
      else if (file.type.startsWith('video/')) kind = 'video';

      await onAddAsset({
        id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        projectId: project.id,
        kind,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataUrl,
        tags: [kind === 'audio' ? '外部音軌' : kind === 'video' ? '影片素材' : '上傳參考'],
        source: 'upload',
        createdAt: new Date().toISOString(),
      });
    }
    setNotice(`已匯入 ${files.length} 個資產至本機 IndexedDB。`);
  };

  const togglePlayAudio = (id: string, dataUrl?: string) => {
    if (!dataUrl) return;
    if (playingId === id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
      return;
    }
    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(dataUrl);
    audioRef.current = audio;
    audio.onended = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
    setPlayingId(id);
  };

  const bindToCharacter = (asset: MediaAsset, characterId: string) => {
    if (!characterId || !asset.dataUrl) return;
    onUpdateProject((prev) => ({
      ...prev,
      characters: prev.characters.map((c) =>
        c.id === characterId ? { ...c, referenceImageUrl: asset.dataUrl } : c
      ),
    }));
    setNotice(`已將「${asset.name}」綁定為角色定裝參考圖。`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
            <button
              type="button"
              onClick={() => setScope('project')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                scope === 'project'
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              本專案 ({assets.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('studio')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                scope === 'studio'
                  ? 'bg-[#E5A93B] text-[#111215]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              全工作室 ({allAssets.length})
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F8F9FB] dark:bg-[#0B0D10] p-1">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === opt.id
                    ? 'bg-slate-200/80 dark:bg-[#1E2430] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋檔名或標籤…"
            className="w-44 rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
          />
          <select
            value={uploadKind}
            onChange={(e) => setUploadKind(e.target.value as AssetKind)}
            className="rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-[#E5A93B] focus:outline-none"
          >
            <option value="character">歸類：角色參考</option>
            <option value="location">歸類：場地</option>
            <option value="prop">歸類：道具</option>
            <option value="audio">歸類：音軌</option>
          </select>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*,audio/*,video/*"
            className="hidden"
            onChange={(e) => handleUploadFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3.5 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#F0BC55] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>上傳資產</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
        <span>
          目前顯示 {visible.length} / {assets.length} 項資產
        </span>
        <span>本機 IndexedDB 容量估算：{formatFileSize(estimateBytes(assets))}</span>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#E5A93B]/30 bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10 px-4 py-2.5 text-xs text-[#784F00] dark:text-[#FDECC4]">
          {notice}
        </div>
      )}

      {/* Drop Zone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleUploadFiles(e.dataTransfer.files);
        }}
        className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-[#F1F3F6] dark:bg-[#10131A] px-6 py-5 text-center text-xs text-slate-600 dark:text-slate-400"
      >
        可將角色定裝圖、場地參考照、BGM 配樂或音效檔直接拖曳至此處匯入資產庫
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D] py-14 text-center text-sm text-slate-600 dark:text-slate-400">
          目前篩選條件下尚無資產。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((asset) => (
            <article
              key={asset.id}
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-white/8 bg-white dark:bg-[#12161D]"
            >
              {asset.kind === 'audio' ? (
                <div className="flex aspect-[16/10] flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#181E29] to-[#0D1015] p-4">
                  <Music className="h-7 w-7 stroke-[1.4] text-[#9A6700] dark:text-[#E5A93B]" />
                  <button
                    type="button"
                    onClick={() => togglePlayAudio(asset.id, asset.dataUrl)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-[#F4F5F7]/85 dark:bg-[#0B0D10]/70 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 hover:bg-white/10"
                  >
                    {playingId === asset.id ? (
                      <>
                        <Square className="h-3 w-3 text-[#9A6700] dark:text-[#E5A93B]" />
                        <span>停止</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5 text-[#9A6700] dark:text-[#E5A93B]" />
                        <span>試聽音軌</span>
                      </>
                    )}
                  </button>
                </div>
              ) : asset.kind === 'video' ? (
                <div className="relative flex aspect-[16/10] items-center justify-center bg-black">
                  {asset.dataUrl ? (
                    <video
                      src={asset.dataUrl}
                      controls
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Film className="h-7 w-7 text-slate-500" />
                  )}
                </div>
              ) : (
                <MediaThumb
                  src={asset.dataUrl}
                  alt={asset.name}
                  kind={asset.kind === 'character' ? 'character' : asset.kind === 'prop' ? 'prop' : 'location'}
                  className="aspect-[16/10] w-full"
                />
              )}

              <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                <div className="space-y-1">
                  <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100" title={asset.name}>
                    {asset.name}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 tabular-nums">
                    {scope === 'studio' ? `${getProjectTitle(asset.projectId)} · ` : ''}
                    {asset.source} · {formatFileSize(asset.sizeBytes)}
                    {asset.language ? ` · ${asset.language}` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-white/6 pt-2.5">
                  {scope === 'studio' && asset.projectId !== project.id ? (
                    <button
                      type="button"
                      onClick={() => handleCopyToCurrent(asset)}
                      className="rounded border border-[#E5A93B]/40 bg-[#E5A93B]/14 dark:bg-[#E5A93B]/10 px-2 py-1 text-[11px] text-[#784F00] dark:text-[#FCE7B2] hover:bg-[#E5A93B]/20 whitespace-nowrap"
                    >
                      引用至本專案
                    </button>
                  ) : (asset.kind === 'character' ||
                      asset.kind === 'location' ||
                      asset.kind === 'prop') &&
                    project.characters.length > 0 ? (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        bindToCharacter(asset, e.target.value);
                        e.target.value = '';
                      }}
                      className="max-w-[130px] rounded border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300 focus:border-[#E5A93B] focus:outline-none"
                    >
                      <option value="">綁定至角色…</option>
                      {project.characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] text-slate-500">{asset.kind}</span>
                  )}

                  <div className="flex items-center gap-1">
                    {asset.dataUrl && (
                      <button
                        type="button"
                        onClick={() => triggerDataUrlDownload(asset.dataUrl!, asset.name)}
                        className="rounded p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100"
                        title="下載"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteAsset(asset.id)}
                      className="rounded p-1 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                      title="刪除"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
