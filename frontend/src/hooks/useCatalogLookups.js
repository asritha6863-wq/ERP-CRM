import { useState, useEffect, useCallback } from 'react';
import api from '../services/api.js';

// Master lists used by the Model Master screens, keyed by the form field they fill
export const CATALOG_MASTERS = {
  categories:        'categories',
  productCategories: 'product-categories',
  subCategories:     'sub-categories',
  brands:            'brands',
  genders:           'genders',
  collections:       'collections',
  subCollections:    'sub-collections',
  workstyles:        'workstyles',
  articles:          'articles',
  forms:             'forms',
  metalColors:       'metal-colors',
  purities:          'purities',
  suppliers:         'suppliers',
  designNames:       'design-names',
  labs:              'labs',
  sizes:             'sizes',
  branches:          'branches',
};

const EMPTY = Object.fromEntries([...Object.keys(CATALOG_MASTERS), 'products'].map((k) => [k, []]));

// Loads every list once; a failed list stays empty so the rest of the screen still works
export default function useCatalogLookups() {
  const [lookups, setLookups] = useState(EMPTY);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    const get = (url, params = { limit: 100 }) => api.get(url, { params }).then((r) => r.data.data || []).catch(() => []);
    const keys = Object.keys(CATALOG_MASTERS);
    const lists = await Promise.all([
      ...keys.map((k) => get(`/masters/${CATALOG_MASTERS[k]}`)),
      get('/products'),
    ]);
    setLookups(Object.fromEntries([...keys, 'products'].map((k, i) => [k, lists[i]])));
    setLoading(false);
  }, []);

  useEffect(() => { reload(); }, [reload]);
  return { lookups, loading, reload };
}
