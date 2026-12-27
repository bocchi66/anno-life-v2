import type { SectionKey } from "@/lib/media";

export function entryHref(section: SectionKey, itemId: string) {
  return `/archive/${section}/${itemId}`;
}
