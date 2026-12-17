<script lang="ts">
  import { t } from '$lib/i18n';
  import { focusInlineEditor } from '$lib/utils/inlineEditorFocus';
  import { updateCamera, removeCamera } from '$lib/stores/project';
  import type { SavedCamera } from '$lib/models/types';

  let { cameras = [], onAdd, onView, onClose, onDownload }: {
    cameras: SavedCamera[];
    onAdd: () => void;
    onView: (camera: SavedCamera) => void;
    onClose: () => void;
    onDownload?: () => void;
  } = $props();

  let editingId = $state<string | null>(null);
  let draftName = $state('');

  function startRename(cam: SavedCamera, e: MouseEvent) {
    e.stopPropagation();
    editingId = cam.id;
    draftName = cam.name;
  }

  function commitRename() {
    if (editingId) updateCamera(editingId, { name: draftName });
    editingId = null;
  }

  function onRenameKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
    else if (e.key === 'Escape') { e.stopPropagation(); editingId = null; }
  }

  function onDelete(cam: SavedCamera, e: MouseEvent) {
    e.stopPropagation();
    if (confirm($t('savedCameras.deleteConfirm'))) removeCamera(cam.id);
  }
</script>

<div class="absolute top-4 left-4 z-50 bg-gray-900/95 rounded-xl shadow-2xl backdrop-blur-sm overflow-hidden" style="width: 260px; max-height: calc(100vh - 8rem);">
  <div class="flex items-center justify-between px-3 py-2 border-b border-gray-700">
    <span class="text-white text-sm font-medium">{$t('savedCameras.title')}</span>
    <div class="flex items-center gap-1">
      <button
        class="p-1 text-blue-400 hover:text-blue-300"
        onclick={onAdd}
        title={$t('savedCameras.add')}
        aria-label={$t('savedCameras.add')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M23 7l-7 5 7 5V7z"/>
          <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
          <line x1="20" y1="2" x2="20" y2="2"/>
        </svg>
      </button>
      {#if onDownload}
        <button
          type="button"
          class="p-1 text-blue-400 hover:text-blue-300 disabled:opacity-40 disabled:cursor-not-allowed"
          onclick={onDownload}
          disabled={cameras.length === 0}
          title={$t('savedCameras.downloadManifest')}
          aria-label={$t('savedCameras.downloadManifest')}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </button>
      {/if}
      <button class="text-gray-400 hover:text-white text-lg leading-none px-1" onclick={onClose} aria-label={$t('savedCameras.close')}>✕</button>
    </div>
  </div>

  <div class="overflow-y-auto" style="max-height: calc(100vh - 12rem);">
    {#if cameras.length === 0}
      <div class="px-3 py-4 text-xs text-gray-400">{$t('savedCameras.empty')}</div>
    {:else}
      {#each cameras as cam (cam.id)}
        <!-- A plain div row with three SIBLING controls (view zone, edit, delete) — never a
             button nested inside a button. A click on a child of a native <button> still
             bubbles up and fires the button's own click, so the old single-button-row design
             made every click inside the row (even one meant only for an inner element) also
             fire onView(); the row below avoids that entirely rather than relying on
             stopPropagation to override it. -->
        <div class="w-full flex items-center gap-2 px-3 py-2 border-b border-gray-800 last:border-b-0 hover:bg-gray-800 transition-colors">
          {#if editingId === cam.id}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-gray-400 shrink-0">
              <path d="M23 7l-7 5 7 5V7z"/>
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
            </svg>
            <input
              use:focusInlineEditor={{ select: true }}
              type="text"
              bind:value={draftName}
              onblur={commitRename}
              onkeydown={onRenameKeydown}
              aria-label={$t('savedCameras.rename')}
              class="flex-1 min-w-0 rounded bg-white/10 px-1.5 py-0.5 text-xs text-white border border-white/30 outline-none"
            />
          {:else}
            <button
              type="button"
              class="flex-1 min-w-0 flex items-center gap-2 text-left"
              onclick={() => onView(cam)}
              title={$t('savedCameras.view')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-gray-400 shrink-0">
                <path d="M23 7l-7 5 7 5V7z"/>
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
              </svg>
              <span class="flex-1 min-w-0 truncate text-sm text-gray-200">{cam.name}</span>
            </button>
            <button
              type="button"
              class="text-gray-500 hover:text-white text-sm leading-none px-1 shrink-0"
              onclick={(e) => startRename(cam, e)}
              aria-label={$t('savedCameras.rename')}
              title={$t('savedCameras.rename')}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
          {/if}
          <button
            type="button"
            class="text-gray-500 hover:text-white text-sm leading-none px-1 shrink-0"
            onclick={(e) => onDelete(cam, e)}
            aria-label={$t('savedCameras.delete')}
            title={$t('savedCameras.delete')}
          >✕</button>
        </div>
      {/each}
    {/if}
  </div>
</div>
