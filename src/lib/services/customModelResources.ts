import type { Project } from '$lib/models/types';
import { cloneModel } from '$lib/utils/furnitureModelResources';

// loadCustomModel pulls in GLTFLoader and several decode/repack utilities -- genuinely heavy,
// so it stays lazy-loaded via a dynamic import, same as before. The difference is *where* that
// boundary sits: it used to be at this whole module's own import site (furnitureModelLoader.ts
// dynamically importing customModelResources itself), which meant acquireCustomModel() below
// could never run synchronously with respect to a caller's own disposal of the previous model --
// see the comment on acquireCustomModel for why that mattered. Moving the dynamic import to just
// this one line keeps the bundle-splitting intact while letting everything else in this file,
// in particular the ref-counted cache's bookkeeping, be called synchronously.
type LoadCustomModel = typeof import('./customModelLoader')['loadCustomModel'];
let loadCustomModelFn: Promise<LoadCustomModel> | null = null;
function getLoadCustomModel(): Promise<LoadCustomModel> {
  if (!loadCustomModelFn) loadCustomModelFn = import('./customModelLoader').then(m => m.loadCustomModel);
  return loadCustomModelFn;
}

type Owner = Awaited<ReturnType<LoadCustomModel>>;
type Entry = {
  users: number; source?: string; metadata: string; controller: AbortController; owner?: Owner;
  ready: Promise<Owner>;
  /** Set while this entry has zero users but hasn't been torn down yet -- see acquireCustomModel. */
  cleanupPending?: boolean;
};
const projects = new WeakMap<Project, Map<string, Entry>>();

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
  let entries = projects.get(project);
  if (!entries) { entries = new Map(); projects.set(project, entries); }
  const definition = project.customModels?.find(model => model.id === id);
  const source = definition && project.projectPackage?.assets[`assets/${definition.assetName}`];
  const metadata = JSON.stringify(definition) ?? '';
  let entry = entries.get(id);
  if (entry && (entry.source !== source || entry.metadata !== metadata)) {
    entry = undefined; // stale definition -- fall through to create a fresh entry below, same
    // as the original code: the orphaned old entry is left for its own existing leases to
    // release and dispose in their own time, not torn down eagerly out from under them here.
  }
  if (entry) {
    entry.cleanupPending = false; // re-acquired before its deferred teardown ran -- cancel it
  } else {
    const controller = new AbortController();
    const created: Entry = { users: 0, source, metadata, controller, ready: undefined! };
    created.ready = getLoadCustomModel()
      .then(loadCustomModel => loadCustomModel(project, id, controller.signal))
      .then(owner => {
        created.owner = owner;
        if (!created.users) owner.dispose();
        return owner;
      });
    entry = created; entries.set(id, entry);
  }
  const retained = entry;
  retained.users++;
  let released = false;
  return {
    model: retained.ready.then(owner => released ? null : cloneModel(owner.scene)),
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
