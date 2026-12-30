import { useEffect, useRef, useState } from 'react';
import { Copy, Check, Send, Trash2, X, Loader2 } from 'lucide-react';
import type {
  AgentOverridesMap,
  AIProviderSettings,
  ChatMessage,
  DramaProject,
  Episode,
  StudioAgentId,
} from '../types';
import { buildApiConfig, buildProjectContextSummary } from '../lib/api';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  project: DramaProject;
  activeEpisode?: Episode;
  settings: AIProviderSettings;
  agentOverrides: AgentOverridesMap;
  onUpdateChatHistory: (messages: ChatMessage[]) => void;
}

const AGENT_PICKER: Array<{ id: StudioAgentId | 'auto'; label: string }> = [
  { id: 'auto', label: '自動分派' },
  { id: 'scriptwriter', label: '編劇' },
  { id: 'storyboarder', label: '分鏡' },
  { id: 'art_director', label: '美術' },
  { id: 'localization', label: '在地化' },
  { id: 'continuity_qc', label: '審校' },
];

const QUICK_PROMPTS = [
  '幫我強化本集最後 5 秒的懸疑鉤子與反轉張力',
  '潤飾林深與周默的對話，讓潛台詞更像電影對白',
  '規劃下一集的 3 個關鍵衝突節點與結尾懸念',
  '為目前第 1 個鏡頭提供更具電影感的英文 ComfyUI 攝影 Prompt',
];

export function ChatDrawer({
  open,
  onClose,
  project,
  activeEpisode,
  settings,
  agentOverrides,
  onUpdateChatHistory,
}: ChatDrawerProps) {
  const [selectedAgent, setSelectedAgent] = useState<StudioAgentId | 'auto'>('auto');
  const [activeRoutedLabel, setActiveRoutedLabel] = useState('');
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [project.chatHistory, streamDraft, open]);

  if (!open) return null;

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streaming) return;
    setError('');
    setInput('');

    const userMsg: ChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...project.chatHistory, userMsg];
    onUpdateChatHistory(nextHistory);
    setStreaming(true);
    setStreamDraft('');
    setActiveRoutedLabel('');
    let routedAgentId: StudioAgentId = selectedAgent === 'auto' ? 'showrunner' : selectedAgent;
    let routedAgentName = '';

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.slice(-16).map((m) => ({ role: m.role, content: m.content })),
          projectContext: buildProjectContextSummary(project, activeEpisode),
          agentId: selectedAgent,
          agentOverrides,
          config: buildApiConfig(settings),
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error(`對話服務暫時無法使用 (HTTP ${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          try {
            const ev = JSON.parse(payloadStr) as {
              type: 'delta' | 'done' | 'error' | 'agent_routed';
              text?: string;
              error?: string;
              agentId?: StudioAgentId;
              agentName?: string;
            };
            if (ev.type === 'agent_routed' && ev.agentId && ev.agentName) {
              routedAgentId = ev.agentId;
              routedAgentName = ev.agentName;
              setActiveRoutedLabel(ev.agentName);
            } else if (ev.type === 'delta' && ev.text) {
              accumulated += ev.text;
              setStreamDraft(accumulated);
            } else if (ev.type === 'error') {
              throw new Error(ev.error || '串流生成錯誤');
            }
          } catch (innerErr) {
            if (innerErr instanceof Error && innerErr.message !== 'Unexpected end of JSON input') {
              throw innerErr;
            }
          }
        }
      }

      const finalMsg: ChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: 'assistant',
        content: accumulated || '（無回覆內容）',
        agentId: routedAgentId,
        agentName: routedAgentName || undefined,
        createdAt: new Date().toISOString(),
      };
      onUpdateChatHistory([...nextHistory, finalMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '發送訊息失敗');
    } finally {
      setStreaming(false);
      setStreamDraft('');
      setActiveRoutedLabel('');
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <aside
      aria-label="內建 AI 編導對話窗"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[400px] flex-col border-l border-slate-300/80 dark:border-white/10 bg-[#F1F3F6] dark:bg-[#101319] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/8 px-5 py-4">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">AI 編導對話窗</h2>
          <p className="truncate text-xs text-slate-600 dark:text-slate-400">
            {project.title}
            {activeEpisode ? ` · 第 ${activeEpisode.episodeNumber} 集` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="清空對話"
            onClick={() => onUpdateChatHistory([])}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="關閉對話窗"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 dark:text-slate-400 transition-colors hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-white/8 bg-slate-100 dark:bg-[#0D1015] px-4 py-2">
        {AGENT_PICKER.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedAgent(item.id)}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedAgent === item.id
                ? 'bg-[#E5A93B] text-[#111215]'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-900/6 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {project.chatHistory.length === 0 && !streaming && (
          <div className="py-8 text-sm text-slate-600 dark:text-slate-400">
            對話窗已自動讀取目前專案的劇本、角色與場地脈絡，直接輸入你的創作問題即可開始討論。
          </div>
        )}

        {project.chatHistory.map((msg) => (
          <div
            key={msg.id}
            className={`group flex flex-col gap-1 ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span>{msg.role === 'user' ? '你' : msg.agentName || '總編導協調代理'}</span>
              {msg.role === 'assistant' && (
                <button
                  type="button"
                  onClick={() => handleCopy(msg.id, msg.content)}
                  className="inline-flex items-center gap-1 opacity-70 transition-opacity hover:text-slate-900 dark:hover:text-slate-200 hover:opacity-100"
                >
                  {copiedId === msg.id ? (
                    <Check className="h-3 w-3 text-[#9A6700] dark:text-[#E5A93B]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedId === msg.id ? '已複製' : '複製'}</span>
                </button>
              )}
            </div>
            <div
              className={`max-w-[92%] whitespace-pre-wrap rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[#E5A93B]/18 dark:bg-[#E5A93B]/15 text-[#784F00] dark:text-[#FDECC4] border border-[#E5A93B]/25'
                  : 'bg-slate-100 dark:bg-[#171C24] text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-white/6'
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {streaming && (
          <div className="flex flex-col items-start gap-1">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
              <Loader2 className="h-3 w-3 animate-spin text-[#9A6700] dark:text-[#E5A93B]" />
              <span>{activeRoutedLabel ? `${activeRoutedLabel}撰寫中…` : 'Showrunner 分派中…'}</span>
            </div>
            <div className="max-w-[92%] whitespace-pre-wrap rounded-lg border border-slate-200/80 dark:border-white/6 bg-slate-100 dark:bg-[#171C24] px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {streamDraft || '…'}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
            {error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-200 dark:border-white/8 px-5 py-3">
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={streaming}
              onClick={() => sendMessage(q)}
              className="rounded-md border border-slate-200 dark:border-white/8 bg-[#F8F9FB] dark:bg-[#161A22] px-2.5 py-1 text-left text-xs text-slate-700 dark:text-slate-300 transition-colors hover:border-[#E5A93B]/40 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-end gap-2"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="詢問劇情反轉、潤飾台詞或優化 Prompt…"
            className="flex-1 resize-none rounded-lg border border-slate-300/80 dark:border-white/10 bg-[#F8F9FB] dark:bg-[#0B0D10] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#E5A93B] focus:outline-none"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E5A93B] text-[#111215] transition-colors hover:bg-[#F0BC55] disabled:opacity-40"
            aria-label="送出訊息"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </aside>
  );
}
