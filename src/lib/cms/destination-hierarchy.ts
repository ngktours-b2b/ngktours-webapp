import type { CmsDestination } from "@/types/media";
import type { DestinationType } from "@/types/tours-master";

export type DestinationServiceCountBucket = {
  /** Total count = childrenTotal + direct */
  total: number;
  /** Sum of immediate children's totals (recursively) */
  childrenTotal: number;
  /** Services directly linked to this destination and NOT linked to any of its descendants */
  direct: number;
};

export type DestinationServiceCounts = {
  published: DestinationServiceCountBucket;
  draft: DestinationServiceCountBucket;
};

export type ServiceDestinationAssociation = {
  serviceId: string;
  status: "published" | "draft" | "archived";
  destinationIds: readonly string[];
};

export type DestinationTreeNode = {
  destination: CmsDestination;
  depth: number;
  children: DestinationTreeNode[];
  descendantCount: number;
};

export const DESTINATION_TYPE_RANK: Record<DestinationType, number> = {
  country: 0,
  region: 1,
  city: 2,
  area: 3,
};

function compareDestinations(a: CmsDestination, b: CmsDestination): number {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
}

/**
 * Build a dynamic multi-level hierarchy tree from flat `cms_destinations` rows.
 * Any record whose `parentId` is null, missing, or would form a cycle is placed at root level
 * so no database record is ever silently dropped.
 */
export function buildDestinationTree(
  destinations: readonly CmsDestination[],
): DestinationTreeNode[] {
  const byId = new Map<string, CmsDestination>();
  for (const d of destinations) {
    byId.set(d.id, d);
  }

  // Detect any cyclic parent pointers defensively
  const safeParentId = (d: CmsDestination): string | null => {
    if (!d.parentId || d.parentId === d.id || !byId.has(d.parentId)) {
      return null;
    }
    const visited = new Set<string>([d.id]);
    let cursor: string | null = d.parentId;
    while (cursor) {
      if (visited.has(cursor)) return null;
      visited.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
    return d.parentId;
  };

  const childrenByParent = new Map<string | null, CmsDestination[]>();
  for (const d of destinations) {
    const pid = safeParentId(d);
    const list = childrenByParent.get(pid) ?? [];
    list.push(d);
    childrenByParent.set(pid, list);
  }

  for (const list of childrenByParent.values()) {
    list.sort(compareDestinations);
  }

  const buildNode = (destination: CmsDestination, depth: number): DestinationTreeNode => {
    const rawChildren = childrenByParent.get(destination.id) ?? [];
    const children = rawChildren.map((child) => buildNode(child, depth + 1));
    const descendantCount = children.reduce(
      (sum, child) => sum + 1 + child.descendantCount,
      0,
    );
    return {
      destination,
      depth,
      children,
      descendantCount,
    };
  };

  const roots = childrenByParent.get(null) ?? [];
  return roots.map((root) => buildNode(root, 0));
}

/**
 * Filter a destination tree by search query.
 * Keeps any node that matches OR has a matching descendant (so hierarchy context is preserved).
 * Also returns the set of ancestor IDs that should be auto-expanded to reveal matches.
 */
export function filterDestinationTree(
  roots: readonly DestinationTreeNode[],
  search: string,
): { nodes: DestinationTreeNode[]; autoExpandedIds: Set<string> } {
  const term = search.trim().toLowerCase();
  if (!term) {
    return { nodes: [...roots], autoExpandedIds: new Set() };
  }

  const autoExpandedIds = new Set<string>();

  const matchesSelf = (d: CmsDestination): boolean => {
    if (d.name.toLowerCase().includes(term)) return true;
    if (d.slug.toLowerCase().includes(term)) return true;
    if ((d.destinationType ?? "city").toLowerCase().includes(term)) return true;
    if (d.countryCode.toLowerCase().includes(term)) return true;
    // Also match translated names if present
    for (const localePayload of Object.values(d.translations ?? {})) {
      const translatedName = localePayload?.name;
      if (typeof translatedName === "string" && translatedName.toLowerCase().includes(term)) {
        return true;
      }
    }
    return false;
  };

  const filterNode = (node: DestinationTreeNode): DestinationTreeNode | null => {
    const selfMatches = matchesSelf(node.destination);
    const filteredChildren = node.children
      .map(filterNode)
      .filter((child): child is DestinationTreeNode => child !== null);

    if (filteredChildren.length > 0) {
      autoExpandedIds.add(node.destination.id);
    }

    if (selfMatches || filteredChildren.length > 0) {
      return {
        ...node,
        children: filteredChildren,
      };
    }

    return null;
  };

  const nodes = roots
    .map(filterNode)
    .filter((node): node is DestinationTreeNode => node !== null);

  return { nodes, autoExpandedIds };
}

/**
 * Flatten a destination tree into display order, honoring expanded node IDs.
 */
export function flattenDestinationTree(
  roots: readonly DestinationTreeNode[],
  expandedIds: ReadonlySet<string>,
): DestinationTreeNode[] {
  const rows: DestinationTreeNode[] = [];
  const visit = (node: DestinationTreeNode) => {
    rows.push(node);
    if (node.children.length > 0 && expandedIds.has(node.destination.id)) {
      for (const child of node.children) {
        visit(child);
      }
    }
  };
  for (const root of roots) {
    visit(root);
  }
  return rows;
}

/**
 * Compute hierarchical service counts per destination from real DB associations.
 *
 * Rules:
 * - Archived services are excluded. Published and draft counts are tracked separately.
 * - A service linked to multiple cities counts once under each associated city.
 * - A parent's `childrenTotal` equals the recursive sum of its immediate children's `total`.
 * - No double-counting: if a service is linked to BOTH a parent (e.g. UAE) and any of its
 *   descendants (e.g. Dubai), it is counted under the descendant and NOT as a direct
 *   association on the parent.
 * - Direct parent associations (a service linked to a parent with NO descendant links under
 *   that parent) are preserved transparently in `direct` and included in `total = childrenTotal + direct`.
 */
export function computeHierarchicalServiceCounts(
  destinations: readonly CmsDestination[],
  associations: readonly ServiceDestinationAssociation[],
): Record<string, DestinationServiceCounts> {
  const roots = buildDestinationTree(destinations);

  // Precompute descendant ID set for every destination in the tree
  const descendantsById = new Map<string, Set<string>>();
  const collectDescendants = (node: DestinationTreeNode): Set<string> => {
    const desc = new Set<string>();
    for (const child of node.children) {
      desc.add(child.destination.id);
      for (const grand of collectDescendants(child)) {
        desc.add(grand);
      }
    }
    descendantsById.set(node.destination.id, desc);
    return desc;
  };
  for (const root of roots) {
    collectDescendants(root);
  }

  // Direct counts per destination (excluding any service that also links to a descendant)
  const directPublished = new Map<string, number>();
  const directDraft = new Map<string, number>();

  for (const assoc of associations) {
    if (assoc.status !== "published" && assoc.status !== "draft") continue;
    const uniqueDestIds = new Set(assoc.destinationIds);
    const targetMap = assoc.status === "published" ? directPublished : directDraft;

    for (const destId of uniqueDestIds) {
      const descendants = descendantsById.get(destId);
      if (!descendants) continue;

      let hasDescendantLink = false;
      for (const otherId of uniqueDestIds) {
        if (otherId !== destId && descendants.has(otherId)) {
          hasDescendantLink = true;
          break;
        }
      }

      if (!hasDescendantLink) {
        targetMap.set(destId, (targetMap.get(destId) ?? 0) + 1);
      }
    }
  }

  // Bottom-up recursive aggregation
  const result: Record<string, DestinationServiceCounts> = {};

  const aggregate = (node: DestinationTreeNode): DestinationServiceCounts => {
    let pubChildren = 0;
    let draftChildren = 0;

    for (const child of node.children) {
      const childCounts = aggregate(child);
      pubChildren += childCounts.published.total;
      draftChildren += childCounts.draft.total;
    }

    const pubDirect = directPublished.get(node.destination.id) ?? 0;
    const draftDirect = directDraft.get(node.destination.id) ?? 0;

    const counts: DestinationServiceCounts = {
      published: {
        direct: pubDirect,
        childrenTotal: pubChildren,
        total: pubChildren + pubDirect,
      },
      draft: {
        direct: draftDirect,
        childrenTotal: draftChildren,
        total: draftChildren + draftDirect,
      },
    };

    result[node.destination.id] = counts;
    return counts;
  };

  for (const root of roots) {
    aggregate(root);
  }

  return result;
}
