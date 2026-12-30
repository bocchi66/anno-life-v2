export const ROOT_DOC_CATEGORY = "未归类";
export const MAX_FOLDER_NAME_LEN = 48;

export interface DocFolderNodeLike {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder?: number;
}

export interface DocInFolderLike {
  folderId: string | null;
  archived?: boolean;
}

export interface FolderSelectOption {
  value: string;
  label: string;
  depth: number;
}

/**
 * Normalize a folder name: trim whitespace, strip path separators (`/` and `\`),
 * collapse internal spaces, and cap to MAX_FOLDER_NAME_LEN characters.
 */
export function normalizeFolderName(raw: string): string {
  const cleaned = raw
    .replace(/[/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.slice(0, MAX_FOLDER_NAME_LEN).trim();
}

/**
 * Compare two sibling folders by `sortOrder` ascending, then localized `name`.
 */
export function compareFolders(a: DocFolderNodeLike, b: DocFolderNodeLike): number {
  const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (orderDiff !== 0) return orderDiff;
  return a.name.localeCompare(b.name, "zh-CN");
}

/**
 * Build a map from folder ID to its full `"Parent / Child"` path string.
 * Guards against corrupted parent cycles using a per-walk visited set.
 */
export function buildFolderPathMap(folders: readonly DocFolderNodeLike[]): Map<string, string> {
  const byId = new Map<string, DocFolderNodeLike>();
  for (const folder of folders) {
    byId.set(folder.id, folder);
  }

  const paths = new Map<string, string>();
  for (const folder of folders) {
    const parts: string[] = [];
    const visited = new Set<string>();
    let current: DocFolderNodeLike | undefined = folder;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      parts.push(current.name);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    paths.set(folder.id, parts.reverse().join(" / "));
  }
  return paths;
}

/**
 * Return ancestor folder IDs from the top-most root down to the immediate parent.
 */
export function getFolderAncestorIds(
  folderId: string | null | undefined,
  folders: readonly DocFolderNodeLike[],
): string[] {
  if (!folderId) return [];
  const byId = new Map<string, DocFolderNodeLike>();
  for (const folder of folders) {
    byId.set(folder.id, folder);
  }

  const ancestors: string[] = [];
  const visited = new Set<string>([folderId]);
  let parentId = byId.get(folderId)?.parentId ?? null;
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    ancestors.push(parent.id);
    parentId = parent.parentId;
  }
  return ancestors.reverse();
}

/**
 * Return a Set containing `folderId` itself and every descendant folder ID.
 */
export function getDescendantFolderIds(
  folderId: string,
  folders: readonly DocFolderNodeLike[],
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const list = childrenByParent.get(folder.parentId) ?? [];
    list.push(folder.id);
    childrenByParent.set(folder.parentId, list);
  }

  const result = new Set<string>([folderId]);
  const queue: string[] = [folderId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const childId of childrenByParent.get(current) ?? []) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

/**
 * Validate whether moving `folderId` under `nextParentId` keeps the tree acyclic.
 */
export function isFolderMoveValid(
  folderId: string,
  nextParentId: string | null,
  folders: readonly DocFolderNodeLike[],
): boolean {
  if (nextParentId === null) return true;
  if (nextParentId === folderId) return false;
  const descendants = getDescendantFolderIds(folderId, folders);
  return !descendants.has(nextParentId);
}

/**
 * Build flattened tree-ordered select options (`根目录（未归类）` first, then each folder's full path).
 */
export function buildFolderSelectOptions(
  folders: readonly DocFolderNodeLike[],
): FolderSelectOption[] {
  const byId = new Map<string, DocFolderNodeLike>();
  const childrenMap = new Map<string | null, DocFolderNodeLike[]>();

  for (const folder of folders) {
    byId.set(folder.id, folder);
  }

  for (const folder of folders) {
    const effectiveParent =
      folder.parentId && byId.has(folder.parentId) && folder.parentId !== folder.id
        ? folder.parentId
        : null;
    const list = childrenMap.get(effectiveParent) ?? [];
    list.push(folder);
    childrenMap.set(effectiveParent, list);
  }

  for (const list of childrenMap.values()) {
    list.sort(compareFolders);
  }

  const pathMap = buildFolderPathMap(folders);
  const options: FolderSelectOption[] = [
    { value: "", label: `根目录（${ROOT_DOC_CATEGORY}）`, depth: 0 },
  ];
  const visited = new Set<string>();

  function walk(parentId: string | null, depth: number) {
    for (const folder of childrenMap.get(parentId) ?? []) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      options.push({
        value: folder.id,
        label: pathMap.get(folder.id) ?? folder.name,
        depth,
      });
      walk(folder.id, depth + 1);
    }
  }

  walk(null, 1);
  return options;
}

/**
 * Count non-archived documents inside each folder's entire subtree (including nested subfolders).
 */
export function countDocsInSubtree(
  folders: readonly DocFolderNodeLike[],
  docs: readonly DocInFolderLike[],
): Map<string, number> {
  const byId = new Map<string, DocFolderNodeLike>();
  const childrenMap = new Map<string, DocFolderNodeLike[]>();
  const directCounts = new Map<string, number>();

  for (const folder of folders) {
    byId.set(folder.id, folder);
  }
  for (const folder of folders) {
    if (!folder.parentId || !byId.has(folder.parentId) || folder.parentId === folder.id) continue;
    const list = childrenMap.get(folder.parentId) ?? [];
    list.push(folder);
    childrenMap.set(folder.parentId, list);
  }
  for (const doc of docs) {
    if (doc.archived || !doc.folderId || !byId.has(doc.folderId)) continue;
    directCounts.set(doc.folderId, (directCounts.get(doc.folderId) ?? 0) + 1);
  }

  const totals = new Map<string, number>();
  const visiting = new Set<string>();

  function compute(folderId: string): number {
    const cached = totals.get(folderId);
    if (cached !== undefined) return cached;
    if (visiting.has(folderId)) return 0;
    visiting.add(folderId);

    let sum = directCounts.get(folderId) ?? 0;
    for (const child of childrenMap.get(folderId) ?? []) {
      sum += compute(child.id);
    }
    visiting.delete(folderId);
    totals.set(folderId, sum);
    return sum;
  }

  for (const folder of folders) {
    compute(folder.id);
  }
  return totals;
}

/**
 * Compute how many nested subfolders and non-archived documents live inside `folderId`.
 */
export function computeFolderDeleteImpact(
  folderId: string,
  folders: readonly DocFolderNodeLike[],
  docs: readonly DocInFolderLike[],
): { subfolderCount: number; docCount: number } {
  const subtree = getDescendantFolderIds(folderId, folders);
  const subfolderCount = Math.max(0, subtree.size - 1);
  let docCount = 0;
  for (const doc of docs) {
    if (!doc.archived && doc.folderId && subtree.has(doc.folderId)) {
      docCount += 1;
    }
  }
  return { subfolderCount, docCount };
}
