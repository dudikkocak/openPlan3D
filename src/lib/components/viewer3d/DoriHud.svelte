<script lang="ts">
  import { t } from '$lib/i18n';
  import { computeDoriDistances, formatDoriDistance, DORI_COLORS, getResolutionDimensions } from '$lib/utils/viewer3d/dori';
  import { calculateHorizontalFov } from '$lib/utils/viewer3d/cameraMath';
  import type { CameraResolution, SavedCamera } from '$lib/models/types';

  let { camera = null, fov, resolution, collapsed = false }: { camera?: SavedCamera | null; fov?: number; resolution?: CameraResolution; collapsed?: boolean } = $props();

  // Live preview values win; the saved camera record (then the 90° / 1080p defaults) backfills
  // cameras that predate the resolution setting.
  const safeFov = $derived(fov ?? camera?.fov ?? 90);
  const safeResolution = $derived(resolution ?? camera?.resolution ?? '1080p');
  const dori = $derived(computeDoriDistances(safeFov, safeResolution));
  const resolutionDims = $derived(getResolutionDimensions(safeResolution));
  const aspectRatio = $derived(resolutionDims.width / resolutionDims.height);
  const horizontalFov = $derived(calculateHorizontalFov(safeFov, aspectRatio));

  const levels = $derived([
    { key: 'detect', label: 'viewerDori.detect', distance: dori.detect, color: DORI_COLORS.detect },
    { key: 'observe', label: 'viewerDori.observe', distance: dori.observe, color: DORI_COLORS.observe },
    { key: 'recognize', label: 'viewerDori.recognize', distance: dori.recognize, color: DORI_COLORS.recognize },
    { key: 'identify', label: 'viewerDori.identify', distance: dori.identify, color: DORI_COLORS.identify },
  ]);
</script>

<div class="absolute bottom-[66px] left-4 z-40 bg-black/80 text-white text-xs rounded-lg backdrop-blur-sm p-3 min-w-[160px] select-none transition-all">
  <div class="flex items-center justify-between mb-2">
    <span class="font-semibold text-white/90 text-sm flex items-center gap-1.5">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M23 7l-7 5 7 5V7z"/>
        <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
      </svg>
      {$t('viewerDori.title')}
    </span>
    <button 
      class="text-white/50 hover:text-white text-lg leading-none" 
      onclick={() => collapsed = !collapsed}
      aria-label={collapsed ? $t('viewerDori.expand') : $t('viewerDori.collapse')}
    >
      {collapsed ? '+' : '−'}
    </button>
  </div>

  <div class="text-[10px] text-cyan-400 mb-2 font-mono">
    {$t('viewerDori.fovDisplay', { h: horizontalFov.toFixed(1), v: safeFov.toFixed(1), w: resolutionDims.width, ht: resolutionDims.height })}
  </div>

  {#if !collapsed}
    <div class="space-y-1.5">
      {#each levels as level}
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full" style="background-color: {level.color};"></span>
            <span class="text-white/80">{$t(level.label as import('$lib/i18n').TranslationKey)}</span>
          </div>
          <span class="font-mono text-white/90">{formatDoriDistance(level.distance)}</span>
        </div>
      {/each}
    </div>
    
    <div class="mt-2 pt-2 border-t border-white/10 text-[10px] text-white/50 leading-tight">
      {$t('viewerDori.standard')}
    </div>
  {/if}
</div>
