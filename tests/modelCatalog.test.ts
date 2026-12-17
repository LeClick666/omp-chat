import { expect, test } from 'bun:test';
import { modelGroups, searchModels } from '../src/shared/components/ModelSwitcher/catalog';

const direct = { provider: 'openai', id: 'gpt-6.3', name: 'GPT-6.3', thinkingLevels: [] };
const codex = { ...direct, provider: 'openai-codex' };
const other = { ...direct, id: 'gpt-6.1', name: 'GPT-6.1' };
const partner = { ...direct, provider: 'Private_Proxy', id: 'code/fast', name: 'Быстрая модель' };
const groups = modelGroups([direct, partner, codex, other], codex.provider);
const find = (text: string) => searchModels(groups, text).flatMap(group => group.models.map(row => row.model));

test('identical model IDs on different providers remain independent; current provider first, server order within it', () => {
    expect(groups.map(group => group.models.map(item => item.model))).toEqual([[codex], [direct, other], [partner]]);
    expect(find('GPT 6.3')).toEqual([codex, direct]);
    expect(find(' OpenAI Codex/gpt63 ')).toEqual([codex]);
    expect(find('openai 6.1')).toEqual([other]);
    expect(find('codex 6.1')).toEqual([]);
});

test('custom providers remain searchable by name and raw ID, with no stale filter after clearing', () => {
    expect(find('PROXY быстрая')).toEqual([partner]);
    expect(find('private_proxy/code/fast')).toEqual([partner]);
    expect(find('   ')).toEqual([codex, direct, other, partner]);
});
