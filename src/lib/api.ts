import type { AIProviderSettings, ComfyWorkflowDefinition, DramaProject, Episode, LanguageCode } from '../types';

// Held strictly in JS memory for the current tab session (never persisted to browser storage)
let sessionCustomAiToken = '';

export function setSessionCustomAiToken(token: string): void {
  sessionCustomAiToken = token.trim();
}

export function getSessionCustomAiToken(): string {
  return sessionCustomAiToken;
}

export function buildApiConfig(settings: AIProviderSettings) {
  let customHeaders: Record<string, string> = {};
  try {
    const parsed = JSON.parse(settings.customHeadersJson || '{}');
    if (parsed && typeof parsed === 'object') {
      customHeaders = parsed;
    }
  } catch {
    customHeaders = {};
  }
  const apiToken =
    settings.provider === 'gemini' ? undefined : sessionCustomAiToken || undefined;
  return {
    provider: settings.provider,
    baseUrl: settings.baseUrl,
    model: settings.model,
    ttsModel: settings.ttsModel,
    timeoutMs: settings.timeoutMs,
    customHeaders,
    ...(apiToken ? { apiToken } : {}),
  };
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error((data as { error?: string }).error || `請求失敗 (HTTP ${resp.status})`);
  }
  return data as T;
}

export function buildProjectContextSummary(project: DramaProject, activeEpisode?: Episode): string {
  const chars = project.characters
    .map((c) => `${c.name}(${c.role}): ${c.personality}`)
    .join('；');
  const locs = project.locations.map((l) => `${l.name}(${l.mood})`).join('；');
  const epInfo = activeEpisode
    ? `目前集數：第 ${activeEpisode.episodeNumber} 集《${activeEpisode.title}》\n本集大綱：${activeEpisode.summary}\n目前鏡頭數：${activeEpisode.shots.length}\n前段台詞：${activeEpisode.shots
        .slice(0, 4)
        .map((s) => `[鏡${s.order} ${s.speaker}] ${s.dialogue}`)
        .join(' / ')}`
    : '';
  return `劇名：《${project.title}》
一句話核心：${project.logline}
風格：${project.visualStyle}｜背景：${project.worldBackground}｜總集數：${project.episodeCount} 集｜比例：${project.aspectRatio}
角色：${chars || '未定'}
場地：${locs || '未定'}
${epInfo}`;
}

export function buildPatchedComfyWorkflow(
  workflow: ComfyWorkflowDefinition,
  values: Record<string, string | number>,
  bindings?: Partial<Record<string, string | number>>
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(workflow.workflowJson)) as Record<
    string,
    { inputs?: Record<string, unknown> }
  >;

  for (const param of workflow.params) {
    const node = cloned[param.nodeId];
    if (!node || !node.inputs) continue;
    let val: string | number = values[param.id] ?? param.defaultValue;
    if (bindings && param.binding !== 'none' && bindings[param.binding] !== undefined) {
      val = bindings[param.binding] as string | number;
    }
    if (param.type === 'number' || param.type === 'seed') {
      const n = Number(val);
      node.inputs[param.inputKey] = Number.isFinite(n) ? n : Number(param.defaultValue) || 0;
    } else {
      node.inputs[param.inputKey] = String(val ?? '');
    }
  }
  return cloned;
}

export async function generateTtsForText(params: {
  text: string;
  language: LanguageCode;
  voice: string;
  style: string;
  ttsModel: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
}): Promise<{ dataUrl: string; sizeBytes: number; mimeType: string }> {
  const res = await postJson<{
    ok: boolean;
    audioBase64: string;
    mimeType: string;
  }>('/api/ai/tts', params);
  const mimeType = res.mimeType || 'audio/wav';
  const dataUrl = `data:${mimeType};base64,${res.audioBase64}`;
  const sizeBytes = Math.round((res.audioBase64.length * 3) / 4);
  return { dataUrl, sizeBytes, mimeType };
}

export function autoDetectComfyParams(
  workflowJson: Record<string, { class_type?: string; inputs?: Record<string, unknown>; _meta?: { title?: string } }>
) {
  const params: ComfyWorkflowDefinition['params'] = [];
  for (const [nodeId, node] of Object.entries(workflowJson)) {
    if (!node || typeof node !== 'object' || !node.inputs) continue;
    const title = node._meta?.title || node.class_type || `Node ${nodeId}`;
    for (const [inputKey, val] of Object.entries(node.inputs)) {
      if (Array.isArray(val)) continue; // node connection link
      if (typeof val !== 'string' && typeof val !== 'number') continue;

      const lk = inputKey.toLowerCase();
      let type: ComfyWorkflowDefinition['params'][number]['type'] =
        typeof val === 'number' ? 'number' : 'text';
      let binding: ComfyWorkflowDefinition['params'][number]['binding'] = 'none';

      if (lk === 'text' || lk === 'prompt' || lk === 'positive') {
        type = 'textarea';
        binding = title.toLowerCase().includes('neg') ? 'negative_prompt' : 'prompt';
      } else if (lk.includes('neg')) {
        type = 'textarea';
        binding = 'negative_prompt';
      } else if (lk === 'seed' || lk === 'noise_seed') {
        type = 'seed';
        binding = 'seed';
      } else if (lk === 'steps') {
        binding = 'steps';
      } else if (lk === 'cfg') {
        binding = 'cfg';
      } else if (lk === 'width') {
        binding = 'width';
      } else if (lk === 'height') {
        binding = 'height';
      } else if (lk === 'image' && (node.class_type || '').toLowerCase().includes('load')) {
        type = 'image';
        binding = 'character_ref';
      } else if (lk === 'filename_prefix') {
        binding = 'filename_prefix';
      } else {
        continue; // keep auto-detect focused & clean
      }

      params.push({
        id: `param_${nodeId}_${inputKey}`,
        label: `${title} · ${inputKey}`,
        nodeId,
        inputKey,
        type,
        binding,
        defaultValue: val,
      });
    }
  }
  return params;
}

export interface ComfyInspectedInput {
  key: string;
  value: string | number | boolean;
  valueType: 'string' | 'number' | 'boolean';
  inferredType: ComfyWorkflowDefinition['params'][number]['type'];
  suggestedBinding: ComfyWorkflowDefinition['params'][number]['binding'];
}

export interface ComfyInspectedNode {
  nodeId: string;
  title: string;
  classType: string;
  mappableInputs: ComfyInspectedInput[];
  linkedInputCount: number;
}

export function inferComfyParamMeta(
  title: string,
  classType: string,
  inputKey: string,
  val: string | number | boolean
): {
  type: ComfyWorkflowDefinition['params'][number]['type'];
  binding: ComfyWorkflowDefinition['params'][number]['binding'];
} {
  const lk = inputKey.toLowerCase();
  const lt = title.toLowerCase();
  const lc = classType.toLowerCase();

  let type: ComfyWorkflowDefinition['params'][number]['type'] =
    typeof val === 'number' ? 'number' : 'text';
  let binding: ComfyWorkflowDefinition['params'][number]['binding'] = 'none';

  if (lk === 'text' || lk === 'prompt' || lk === 'positive') {
    type = 'textarea';
    binding = lt.includes('neg') ? 'negative_prompt' : 'prompt';
  } else if (lk.includes('neg')) {
    type = 'textarea';
    binding = 'negative_prompt';
  } else if (lk === 'seed' || lk === 'noise_seed') {
    type = 'seed';
    binding = 'seed';
  } else if (lk === 'steps') {
    binding = 'steps';
  } else if (lk === 'cfg') {
    binding = 'cfg';
  } else if (lk === 'width') {
    binding = 'width';
  } else if (lk === 'height') {
    binding = 'height';
  } else if (lk === 'image' && lc.includes('load')) {
    type = 'image';
    binding = 'character_ref';
  } else if (lk === 'filename_prefix') {
    binding = 'filename_prefix';
  } else if (typeof val === 'string' && val.length > 60) {
    type = 'textarea';
  }

  return { type, binding };
}

export function inspectComfyNodes(
  workflowJson: Record<
    string,
    { class_type?: string; inputs?: Record<string, unknown>; _meta?: { title?: string } }
  >
): ComfyInspectedNode[] {
  const nodes: ComfyInspectedNode[] = [];
  for (const [nodeId, node] of Object.entries(workflowJson || {})) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) continue;
    const classType = node.class_type || 'UnknownNode';
    const title = node._meta?.title || classType;
    const rawInputs = node.inputs && typeof node.inputs === 'object' ? node.inputs : {};

    const mappableInputs: ComfyInspectedInput[] = [];
    let linkedInputCount = 0;

    for (const [key, val] of Object.entries(rawInputs)) {
      if (Array.isArray(val)) {
        linkedInputCount++;
        continue;
      }
      if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') {
        continue;
      }
      const meta = inferComfyParamMeta(title, classType, key, val);
      mappableInputs.push({
        key,
        value: val,
        valueType: typeof val as 'string' | 'number' | 'boolean',
        inferredType: meta.type,
        suggestedBinding: meta.binding,
      });
    }

    nodes.push({
      nodeId,
      title,
      classType,
      mappableInputs,
      linkedInputCount,
    });
  }
  return nodes;
}

