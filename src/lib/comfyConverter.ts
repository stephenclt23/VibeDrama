import type { ComfyWorkflowDefinition } from '../types';

type ApiWorkflow = ComfyWorkflowDefinition['workflowJson'];

interface ComfyUiInputSlot {
  name?: string;
  type?: string;
  link?: number | null;
  widget?: { name?: string };
}

interface ComfyUiNode {
  id: number | string;
  type?: string;
  title?: string;
  mode?: number;
  properties?: Record<string, unknown>;
  inputs?: ComfyUiInputSlot[];
  outputs?: Array<{ name?: string; type?: string; links?: number[] | null }>;
  widgets_values?: unknown[] | Record<string, unknown>;
}

interface ComfyUiWorkflow {
  nodes: ComfyUiNode[];
  links: Array<[number, number | string, number, number | string, number, string?]>;
}

const SKIP_CLASS_TYPES = new Set([
  'Note',
  'MarkdownNote',
  'Reroute',
  'PrimitiveNode',
  'GetNode',
  'SetNode',
]);

const CONTROL_AFTER_GEN_VALUES = new Set([
  'fixed',
  'increment',
  'decrement',
  'randomize',
]);

/**
 * Known widget value order for popular ComfyUI nodes so UI-layout JSON
 * converts cleanly into accurate API-format input keys.
 * Prefix a key with "__skip__:" to consume UI-only widget slots (like control_after_generate).
 */
const KNOWN_NODE_WIDGETS: Record<string, string[]> = {
  KSampler: ['seed', '__skip__:control_after_generate', 'steps', 'cfg', 'sampler_name', 'scheduler', 'denoise'],
  KSamplerAdvanced: [
    'add_noise',
    'noise_seed',
    '__skip__:control_after_generate',
    'steps',
    'cfg',
    'sampler_name',
    'scheduler',
    'start_at_step',
    'end_at_step',
    'return_with_leftover_noise',
  ],
  SamplerCustom: ['add_noise', 'noise_seed', '__skip__:control_after_generate', 'cfg'],
  RandomNoise: ['noise_seed', '__skip__:control_after_generate'],
  CLIPTextEncode: ['text'],
  CLIPTextEncodeSDXL: ['width', 'height', 'crop_w', 'crop_h', 'target_width', 'target_height', 'text_g', 'text_l'],
  CLIPTextEncodeFlux: ['clip_l', 't5xxl', 'guidance'],
  FluxGuidance: ['guidance'],
  CheckpointLoaderSimple: ['ckpt_name'],
  UNETLoader: ['unet_name', 'weight_dtype'],
  DualCLIPLoader: ['clip_name1', 'clip_name2', 'type'],
  CLIPLoader: ['clip_name', 'type'],
  VAELoader: ['vae_name'],
  LoraLoader: ['lora_name', 'strength_model', 'strength_clip'],
  LoraLoaderModelOnly: ['lora_name', 'strength_model'],
  EmptyLatentImage: ['width', 'height', 'batch_size'],
  EmptySD3LatentImage: ['width', 'height', 'batch_size'],
  LatentUpscale: ['upscale_method', 'width', 'height', 'crop'],
  LatentUpscaleBy: ['upscale_method', 'scale_by'],
  ImageScale: ['upscale_method', 'width', 'height', 'crop'],
  ImageScaleBy: ['upscale_method', 'scale_by'],
  LoadImage: ['image', '__skip__:upload'],
  LoadImageMask: ['image', 'channel', '__skip__:upload'],
  SaveImage: ['filename_prefix'],
  PreviewImage: [],
  ControlNetLoader: ['control_net_name'],
  ControlNetApply: ['strength'],
  ControlNetApplyAdvanced: ['strength', 'start_percent', 'end_percent'],
  IPAdapterUnifiedLoader: ['preset'],
  IPAdapterAdvanced: [
    'weight',
    'weight_type',
    'combine_embeds',
    'start_at',
    'end_at',
    'embeds_scaling',
  ],
  VHS_VideoCombine: [
    'frame_rate',
    'loop_count',
    'filename_prefix',
    'format',
    'pingpong',
    'save_output',
  ],
  VHS_LoadVideo: [
    'video',
    'force_rate',
    'custom_width',
    'custom_height',
    'frame_load_cap',
    'skip_first_frames',
    'select_every_nth',
  ],
  WanImageToVideo: ['width', 'height', 'length', 'batch_size'],
  SVD_img2vid_Conditioning: ['width', 'height', 'video_frames', 'motion_bucket_id', 'fps', 'augmentation_level'],
  BasicScheduler: ['scheduler', 'steps', 'denoise'],
  KSamplerSelect: ['sampler_name'],
  CFGGuider: ['cfg'],
};

export function isComfyUiLayoutJson(raw: unknown): raw is ComfyUiWorkflow {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return Array.isArray(obj.nodes) && Array.isArray(obj.links);
}

export interface ComfyConversionResult {
  workflowJson: ApiWorkflow;
  convertedFromUi: boolean;
  totalSourceNodes: number;
  skippedNodes: number;
  fallbackWidgetNodes: string[];
  mutedOrBypassedCount: number;
}

export function convertComfyUiToApi(ui: ComfyUiWorkflow): ComfyConversionResult {
  const nodeById = new Map<string, ComfyUiNode>();
  for (const n of ui.nodes) {
    if (n && n.id !== undefined) {
      nodeById.set(String(n.id), n);
    }
  }

  // linkId -> { originNodeId, originSlot }
  const linkMap = new Map<number, { originNodeId: string; originSlot: number }>();
  for (const link of ui.links) {
    if (!Array.isArray(link) || link.length < 4) continue;
    const [linkId, originId, originSlot] = link;
    linkMap.set(Number(linkId), {
      originNodeId: String(originId),
      originSlot: Number(originSlot) || 0,
    });
  }

  // Follow Reroute chains & unwrap PrimitiveNode values
  const resolveOrigin = (
    linkId: number,
    visited = new Set<string>()
  ): { kind: 'link'; ref: [string, number] } | { kind: 'primitive'; value: unknown } | null => {
    const info = linkMap.get(linkId);
    if (!info) return null;
    if (visited.has(info.originNodeId)) return null;
    visited.add(info.originNodeId);

    const originNode = nodeById.get(info.originNodeId);
    if (!originNode) return null;

    if (originNode.type === 'Reroute') {
      const firstInputLink = originNode.inputs?.[0]?.link;
      if (typeof firstInputLink === 'number') {
        return resolveOrigin(firstInputLink, visited);
      }
      return null;
    }

    if (originNode.type === 'PrimitiveNode') {
      const wv = originNode.widgets_values;
      if (Array.isArray(wv) && wv.length > 0) {
        return { kind: 'primitive', value: wv[0] };
      }
      return null;
    }

    if (originNode.type && SKIP_CLASS_TYPES.has(originNode.type)) {
      return null;
    }

    return { kind: 'link', ref: [info.originNodeId, info.originSlot] };
  };

  const apiWorkflow: ApiWorkflow = {};
  const fallbackWidgetNodes: string[] = [];
  let skippedNodes = 0;
  let mutedOrBypassedCount = 0;

  for (const node of ui.nodes) {
    if (!node || node.id === undefined) continue;
    const nodeId = String(node.id);
    const classType = String(node.type || node.properties?.['Node name for S&R'] || 'UnknownNode');

    if (SKIP_CLASS_TYPES.has(classType)) {
      skippedNodes++;
      continue;
    }

    // mode 2 = muted, mode 4 = bypassed
    if (node.mode === 2 || node.mode === 4) {
      mutedOrBypassedCount++;
    }

    const title = String(node.title || node.properties?.['Node name for S&R'] || classType);
    const apiInputs: Record<string, unknown> = {};
    const linkedInputNames = new Set<string>();
    const widgetInputNames: string[] = [];

    // 1. Resolve connected node links
    if (Array.isArray(node.inputs)) {
      for (const slot of node.inputs) {
        if (!slot?.name) continue;
        if (slot.widget?.name) {
          widgetInputNames.push(slot.widget.name);
        }
        if (typeof slot.link === 'number') {
          const resolved = resolveOrigin(slot.link);
          if (resolved?.kind === 'link') {
            apiInputs[slot.name] = resolved.ref;
            linkedInputNames.add(slot.name);
          } else if (resolved?.kind === 'primitive') {
            apiInputs[slot.name] = resolved.value;
            linkedInputNames.add(slot.name);
          }
        }
      }
    }

    // 2. Map widget values
    const wv = node.widgets_values;
    if (wv && !Array.isArray(wv) && typeof wv === 'object') {
      // Newer object-style widgets_values (key -> value)
      for (const [k, v] of Object.entries(wv)) {
        if (!linkedInputNames.has(k) && !k.startsWith('__')) {
          apiInputs[k] = v;
        }
      }
    } else if (Array.isArray(wv) && wv.length > 0) {
      const knownSchema = KNOWN_NODE_WIDGETS[classType];
      if (knownSchema) {
        let wi = 0;
        for (let si = 0; si < knownSchema.length && wi < wv.length; si++) {
          const key = knownSchema[si];
          const val = wv[wi];
          if (key.startsWith('__skip__:')) {
            // Only consume control_after_generate if the value actually looks like one
            if (key === '__skip__:control_after_generate') {
              if (typeof val === 'string' && CONTROL_AFTER_GEN_VALUES.has(val)) {
                wi++;
              }
            } else {
              wi++;
            }
            continue;
          }
          if (!linkedInputNames.has(key)) {
            apiInputs[key] = val;
          }
          wi++;
        }
        // Any remaining values beyond known schema
        for (let extra = wi; extra < wv.length; extra++) {
          const val = wv[extra];
          if (typeof val === 'string' && CONTROL_AFTER_GEN_VALUES.has(val)) continue;
          const fallbackKey = widgetInputNames[extra] || `widget_${extra}`;
          if (!linkedInputNames.has(fallbackKey) && !(fallbackKey in apiInputs)) {
            apiInputs[fallbackKey] = val;
          }
        }
      } else if (widgetInputNames.length > 0) {
        // Use explicit slot.widget.name metadata from node.inputs
        let nameIdx = 0;
        for (let wi = 0; wi < wv.length; wi++) {
          const val = wv[wi];
          if (typeof val === 'string' && CONTROL_AFTER_GEN_VALUES.has(val)) continue;
          const key = widgetInputNames[nameIdx++] || `widget_${wi}`;
          if (!linkedInputNames.has(key) && !(key in apiInputs)) {
            apiInputs[key] = val;
          }
        }
      } else {
        // Unknown custom node: expose positional widgets so user can still browse & map them
        let usedFallback = false;
        for (let wi = 0; wi < wv.length; wi++) {
          const val = wv[wi];
          if (typeof val === 'string' && CONTROL_AFTER_GEN_VALUES.has(val)) continue;
          const key = `widget_${wi}`;
          if (!linkedInputNames.has(key)) {
            apiInputs[key] = val;
            usedFallback = true;
          }
        }
        if (usedFallback) {
          fallbackWidgetNodes.push(`#${nodeId} ${title}`);
        }
      }
    }

    apiWorkflow[nodeId] = {
      class_type: classType,
      inputs: apiInputs,
      _meta: { title },
    };
  }

  return {
    workflowJson: apiWorkflow,
    convertedFromUi: true,
    totalSourceNodes: ui.nodes.length,
    skippedNodes,
    fallbackWidgetNodes,
    mutedOrBypassedCount,
  };
}
