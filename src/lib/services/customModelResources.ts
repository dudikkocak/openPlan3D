import type { Project } from '$lib/models/types';
import { loadCustomModel } from './customModelLoader';
import { cloneModel } from '$lib/utils/furnitureModelResources';

type Owner = Awaited<ReturnType<typeof loadCustomModel>>;
type Entry = {
  users: number; source?: string; metadata: string; controller: AbortController; owner?: Owner;
  ready: Promise<Owner>;
  /** Set while this entry has zero users but hasn't been torn down yet -- see acquireCustomModel. */
  cleanupPending?: boolean;
};
// FIX: Use project.id as the key instead of the Project object identity.
// Svelte store updates (like updateCamera) create a new Project object, which would
// otherwise invalidate the WeakMap cache and cause models to reload and flicker.
const projectCaches = new Map<string, Map<string, Entry>>();

/** Acquire an independent instance, sharing decoded source images only while
 * leases remain live. Release after disposing the instance's GPU resources.
 * A released pending lease resolves null; the last lease cancels pending decode.
 *
 * Actual teardown on the last release is deferred by one microtask rather than
 * happening inline: a full scene rebuild (buildWalls) disposes every old furniture
 * container and synchronously recreates them in the same call, so without this
 * delay, a custom model's last user releasing it here -- followed, in the very
 * same synchronous pass, by the rebuilt container re-acquiring the same id -- would
 * dispose the already-decoded model and then immediately re-request it from
 * scratch, visibly flashing back to the procedural fallback and re-fetching the
 * GLB on every project edit, not just ones that actually touch this model. */
export function acquireCustomModel(project: Project, id: string) {
  const projectId = project.id;
  let entries = projectCaches.get(projectId);
  if (!entries) { entries = new Map(); projectCaches.set(projectId, entries); }
  const definition = project.customModels?.find(model => model.id === id);
  const source = definition && project.projectPackage?.assets[`assets/${definition.assetName}`];
  const metadata = JSON.stringify(definition) ?? '';
  let entry = entries.get(id);
  if (entry && (entry.source !== source || entry.metadata !== metadata)) {
    console.warn('[CustomModelResources] Cache invalidation detected for', id, 'source:', entry.source, '!==', source, 'metadata:', entry.metadata, '!==', metadata);
    entry = undefined; // stale definition -- fall through to create a fresh entry below, same
    // as the original code: the orphaned old entry is left for its own existing leases to
    // release and dispose in their own time, not torn down eagerly out from under them here.
  }
  if (entry) {
    entry.cleanupPending = false; // re-acquired before its deferred teardown ran -- cancel it
  } else {
    const controller = new AbortController();
    const created: Entry = { users: 0, source, metadata, controller, ready: undefined! };
    created.ready = loadCustomModel(project, id, controller.signal).then(owner => {
      created.owner = owner;
      if (!created.users) owner.dispose();
      return owner;
    });
    entry = created; entries.set(id, entry);
  }
  const retained = entry;
  retained.users++;
  let released = false;  
  const syncModel = retained.owner ? cloneModel(retained.owner.scene) : null;
  //if (!syncModel) {
  //  console.warn('[CustomModelResources] syncModel is NULL for', id, 'owner exists:', !!retained.owner);
  //}
  return {
    model: retained.ready.then(owner => released ? null : cloneModel(owner.scene)),
      syncModel,
      release() {
      if (released) return;
      released = true;
      if (--retained.users === 0) {
        retained.cleanupPending = true;
        queueMicrotask(() => {
          if (!retained.cleanupPending || retained.users !== 0) return; // reacquired since
          if (entries!.get(id) === retained) entries!.delete(id);
          retained.controller.abort(); retained.owner?.dispose();
        });
      }
    },
  };
}
