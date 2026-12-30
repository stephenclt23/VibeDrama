import type { AspectRatio, Episode, LanguageCode, MediaAsset, ShotItem } from '../types';

export interface ComposeVideoOptions {
  episode: Episode;
  aspectRatio: AspectRatio;
  subtitleLang: LanguageCode;
  primaryLang: LanguageCode;
  burnSubtitles: boolean;
  includeAudio: boolean;
  colorGrade: 'noir' | 'warm' | 'cool' | 'clean';
  assets: MediaAsset[];
  onProgress?: (pct: number, label: string) => void;
}

function getDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  if (aspectRatio === '9:16') return { width: 720, height: 1280 };
  if (aspectRatio === '1:1') return { width: 960, height: 960 };
  return { width: 1280, height: 720 };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';
  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function drawShotFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shot: ShotItem,
  img: HTMLImageElement | null,
  progress: number, // 0..1 within shot
  options: ComposeVideoOptions,
  alpha = 1
) {
  ctx.save();
  ctx.globalAlpha = alpha;

  // Background fill
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, width, height);

  // Smooth Ken Burns transform
  const ease = 0.5 - Math.cos(progress * Math.PI) / 2;
  let scale = 1.04;
  let tx = 0;
  let ty = 0;
  if (shot.cameraMotion === 'zoom-in') {
    scale = 1.0 + ease * 0.14;
  } else if (shot.cameraMotion === 'zoom-out') {
    scale = 1.14 - ease * 0.14;
  } else if (shot.cameraMotion === 'pan-left') {
    scale = 1.12;
    tx = (0.5 - ease) * width * 0.08;
  } else if (shot.cameraMotion === 'pan-right') {
    scale = 1.12;
    tx = (ease - 0.5) * width * 0.08;
  }

  if (img) {
    const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const canvasAspect = width / height;
    let drawW = width;
    let drawH = height;
    if (imgAspect > canvasAspect) {
      drawH = height;
      drawW = height * imgAspect;
    } else {
      drawW = width;
      drawH = width / imgAspect;
    }
    ctx.save();
    ctx.translate(width / 2 + tx, height / 2 + ty);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  } else {
    // Art-directed storyboard slate card fallback
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#161B24');
    grad.addColorStop(1, '#0C0F14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = 'rgba(229, 169, 59, 0.78)';
    ctx.font = `600 ${Math.round(width * 0.022)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`SHOT ${String(shot.order).padStart(2, '0')} · ${shot.framing}`, width / 2, height * 0.42);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = `500 ${Math.round(width * 0.026)}px "Noto Sans TC", sans-serif`;
    const actionLines = wrapLines(ctx, shot.action || shot.sceneHeading, width * 0.76);
    actionLines.forEach((line, i) => {
      ctx.fillText(line, width / 2, height * 0.49 + i * width * 0.04);
    });
  }

  // Subtle color grade tint
  if (options.colorGrade === 'noir') {
    ctx.fillStyle = 'rgba(10, 14, 22, 0.16)';
    ctx.fillRect(0, 0, width, height);
  } else if (options.colorGrade === 'warm') {
    ctx.fillStyle = 'rgba(229, 155, 60, 0.09)';
    ctx.fillRect(0, 0, width, height);
  } else if (options.colorGrade === 'cool') {
    ctx.fillStyle = 'rgba(56, 130, 195, 0.12)';
    ctx.fillRect(0, 0, width, height);
  }

  // Cinematic vignette + subtitle scrim
  const vignette = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.32,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.78
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  if (options.burnSubtitles) {
    const subText =
      options.subtitleLang === options.primaryLang
        ? shot.dialogue
        : shot.translations?.[options.subtitleLang]?.text || shot.dialogue;
    if (subText?.trim()) {
      const scrim = ctx.createLinearGradient(0, height * 0.68, 0, height);
      scrim.addColorStop(0, 'rgba(0,0,0,0)');
      scrim.addColorStop(1, 'rgba(0,0,0,0.82)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, height * 0.68, width, height * 0.32);

      const fontSize = Math.round(options.aspectRatio === '9:16' ? width * 0.052 : height * 0.048);
      ctx.font = `600 ${fontSize}px "Noto Sans TC", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = wrapLines(ctx, subText.trim(), width * 0.84);
      const lineH = fontSize * 1.42;
      const startY = height - height * 0.095 - ((lines.length - 1) * lineH) / 2;

      lines.forEach((line, i) => {
        const y = startY + i * lineH;
        ctx.lineWidth = Math.max(3, fontSize * 0.14);
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(line, width / 2, y);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(line, width / 2, y);
      });
    }
  }

  ctx.restore();
}

export async function composeEpisodeVideo(
  options: ComposeVideoOptions
): Promise<{ blob: Blob; url: string; mimeType: string; durationSec: number }> {
  const { episode, aspectRatio, assets, includeAudio, subtitleLang, onProgress } = options;
  if (!episode.shots.length) {
    throw new Error('本集目前沒有分鏡，無法合成影片');
  }

  const { width, height } = getDimensions(aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法初始化 Canvas 繪圖引擎');

  onProgress?.(4, '載入分鏡影格與音軌資產…');

  const loadedShots: Array<{
    shot: ShotItem;
    img: HTMLImageElement | null;
    durationSec: number;
    audioBuffer: AudioBuffer | null;
  }> = [];

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;

  if (includeAudio && typeof AudioContext !== 'undefined') {
    audioCtx = new AudioContext();
    audioDest = audioCtx.createMediaStreamDestination();
  }

  for (const shot of episode.shots) {
    const img = shot.imageUrl ? await loadImage(shot.imageUrl) : null;
    let audioBuffer: AudioBuffer | null = null;
    if (audioCtx && shot.audioByLang?.[subtitleLang]) {
      const ref = shot.audioByLang[subtitleLang]!;
      const assetDataUrl = ref.startsWith('data:')
        ? ref
        : assets.find((a) => a.id === ref)?.dataUrl;
      if (assetDataUrl) {
        try {
          const arrBuf = await (await fetch(assetDataUrl)).arrayBuffer();
          audioBuffer = await audioCtx.decodeAudioData(arrBuf);
        } catch {
          audioBuffer = null;
        }
      }
    }
    const baseDur = Math.max(2, Number(shot.durationSec) || 5);
    const durationSec = audioBuffer ? Math.max(baseDur, audioBuffer.duration + 0.4) : baseDur;
    loadedShots.push({ shot, img, durationSec, audioBuffer });
  }

  const totalDurationSec = loadedShots.reduce((sum, s) => sum + s.durationSec, 0);

  const canvasStream = canvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (audioDest) {
    tracks.push(...audioDest.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(tracks);

  const preferredMimes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime =
    preferredMimes.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ||
    '';

  const recorder = new MediaRecorder(
    combinedStream,
    chosenMime ? { mimeType: chosenMime, videoBitsPerSecond: 3_200_000 } : undefined
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosenMime || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('影片錄製合成過程發生錯誤'));
  });

  recorder.start(100);

  // Schedule shot audio tracks smoothly
  if (audioCtx && audioDest) {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    let audioCursor = audioCtx.currentTime + 0.08;
    for (const item of loadedShots) {
      if (item.audioBuffer) {
        const src = audioCtx.createBufferSource();
        src.buffer = item.audioBuffer;
        src.connect(audioDest);
        src.start(audioCursor);
      }
      audioCursor += item.durationSec;
    }
  }

  const startMs = performance.now();
  const fadeSec = 0.45;

  // Build cumulative shot timeline
  const timeline: Array<{
    start: number;
    end: number;
    item: (typeof loadedShots)[number];
  }> = [];
  let cursor = 0;
  for (const item of loadedShots) {
    timeline.push({ start: cursor, end: cursor + item.durationSec, item });
    cursor += item.durationSec;
  }

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= totalDurationSec) {
        const last = timeline[timeline.length - 1];
        drawShotFrame(ctx, width, height, last.item.shot, last.item.img, 1, options, 1);
        onProgress?.(98, '封裝影片檔案…');
        resolve();
        return;
      }

      const activeIdx = Math.max(
        0,
        timeline.findIndex((t) => elapsedSec >= t.start && elapsedSec < t.end)
      );
      const active = timeline[activeIdx];
      const localSec = elapsedSec - active.start;
      const progress = Math.min(1, Math.max(0, localSec / active.item.durationSec));

      drawShotFrame(ctx, width, height, active.item.shot, active.item.img, progress, options, 1);

      // Smooth crossfade from previous shot
      if (activeIdx > 0 && localSec < fadeSec) {
        const prev = timeline[activeIdx - 1];
        const prevAlpha = 1 - localSec / fadeSec;
        drawShotFrame(ctx, width, height, prev.item.shot, prev.item.img, 1, options, prevAlpha);
      }

      const pct = Math.min(96, Math.round(5 + (elapsedSec / totalDurationSec) * 91));
      onProgress?.(pct, `合成鏡頭 ${activeIdx + 1} / ${timeline.length}…`);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  const blob = await stopPromise;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
  }
  const url = URL.createObjectURL(blob);
  onProgress?.(100, '影片合成完成');
  return { blob, url, mimeType: blob.type || 'video/webm', durationSec: totalDurationSec };
}
