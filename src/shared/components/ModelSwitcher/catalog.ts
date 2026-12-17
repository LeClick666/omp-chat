import type { ModelOption } from '@/shared/services/omp';
import { providerInfo } from './providers';

// Match both “GPT-6.3” and “gpt63”, without merging IDs used for selection.
const compact = (value: string) => value.toLowerCase().replace(/[\s._-]+/g, '');

export function modelGroups(options: ModelOption[], current?: string) {
    const groups = Array.from(Map.groupBy(options, model => model.provider), ([id, models]) => {
        const provider = providerInfo(id);
        const search = `${compact(id)} ${compact(provider.name)}`;
        return {
            provider,
            models: models.map(model => ({ model, search: `${search} ${compact(model.name)} ${compact(model.id)}` })),
        };
    });
    return groups.sort((a, b) => Number(b.provider.id === current) - Number(a.provider.id === current)
        || a.provider.name.localeCompare(b.provider.name));
}

export type ModelGroup = ReturnType<typeof modelGroups>[number];

export function searchModels(groups: ModelGroup[], query: string) {
    const terms = query.split(/[\s/]+/).map(compact).filter(Boolean);
    if (!terms.length) return groups;
    const results: ModelGroup[] = [];
    for (const { provider, models } of groups) {
        const matches = models.filter(item => terms.every(term => item.search.includes(term)));
        if (matches.length) results.push({ provider, models: matches });
    }
    return results;
}
