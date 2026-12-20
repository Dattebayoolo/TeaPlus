'use client';

import React from 'react';
import type { CategoryRow, MediaItem } from '@/types/media';

/** Loading skeleton shown while a catalog page fetches its rows. */
export function CategorySkeleton() {
  return (
    <div className="loading-skeleton-container">
      {[1, 2, 3].map((n) => (
        <div key={n} className="skeleton-row">
          <div className="skeleton-title" />
          <div className="skeleton-cards">
            {[1, 2, 3, 4, 5, 6].map((m) => (
              <div key={m} className="skeleton-card" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

interface CategoryEmptyStateProps {
  title: string;
  copy: string;
  showClear?: boolean;
  onClear?: () => void;
}

/** Empty / no-results state shared by the catalog pages. */
export function CategoryEmptyState({ title, copy, showClear, onClear }: CategoryEmptyStateProps) {
  return (
    <div className="catalog-empty-state">
      <h3 className="catalog-empty-title">{title}</h3>
      <p className="catalog-empty-copy">{copy}</p>
      {showClear && (
        <button type="button" className="home-empty-action" onClick={onClear}>
          Clear Search
        </button>
      )}
    </div>
  );
}

/**
 * De-duplicate a row list into a hero carousel pool (backdrop-only, unique by
 * id). Identical logic previously lived in all four catalog pages.
 */
export function pickCarouselItems(rows: CategoryRow[], limit = 6): MediaItem[] {
  if (!rows.length) return [];
  const pool = rows.flatMap((r) => r.items).filter((i) => !!i.backdropUrl);
  const seen = new Set<string | number>();
  const unique: MediaItem[] = [];
  for (const item of pool) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
    if (unique.length >= limit) break;
  }
  return unique;
}
