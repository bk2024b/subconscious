import type { Category, CategoryId } from './types';

export const CATEGORIES: Category[] = [
  { id: 'self', name: 'About self' },
  { id: 'objective', name: 'About objective' },
  { id: 'powers', name: 'About powers' },
  { id: 'perception', name: 'About perception' },
  { id: 'godhood', name: 'About godhood' },
  { id: 'creation', name: 'Story of the creation' },
  { id: 'body', name: 'Reprogramming the body' },
  { id: 'others', name: 'About others' },
];

export const DEFAULT_ORDER: CategoryId[] = CATEGORIES.map((c) => c.id);

export function categoryName(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.name ?? id;
}
