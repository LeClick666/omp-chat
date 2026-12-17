// Only the local server knows the installation path. Never compile it into the bundle.
async function localConfig(): Promise<{
    workspace: string; ompUrl: string; version: string; updates: boolean; managed: boolean;
}> {
    const response = await fetch('/omp-config.json');
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
        const message = 'Запустите локальный сервер интерфейса и откройте адрес из терминала.';
        document.getElementById('app')!.textContent = message;
        throw new Error(message);
    }
    return response.json();
}

export const { workspace, ompUrl, version, updates, managed } = await localConfig();

export type Model = { provider: string; modelId: string };
export type ModelOption = {
    provider: string;
    id: string;
    name: string;
    thinkingLevels: string[];
    contextWindow?: number;
    maxTokens?: number;
};
export type ContextUsage = { tokens: number | null; contextWindow?: number; percent?: number | null };
export type UsageWindow = { percent: number; resetMinutes?: number; resetHours?: number };
export type ProviderUsage = {
    generatedAt: number;
    reports: {
        provider: string;
        accountLabel?: string;
        plan?: string;
        bucket?: string;
        fiveHour?: UsageWindow;
        sevenDay?: UsageWindow;
        monthly?: UsageWindow;
    }[];
};
export type Models = { modelList: ModelOption[]; defaultModel?: Model; modelError?: string };
export type RunningSession = { id: string; cwd: string; hostId?: string };
export type Session = RunningSession & {
    projectRoot?: string;
    name?: string;
    firstMessage?: string;
    lastMessageAt?: string;
    modified?: string;
    created?: string;
};
export type TodoPhase = {
    name: string;
    tasks: { content: string; status: 'pending' | 'in_progress' | 'completed' | 'cancelled' | 'abandoned' | 'blocked' }[];
};
export type ImageBlock = { type: 'image'; data: string; mimeType: string };
export type AgentState = {
    isStreaming: boolean;
    isPromptRunning: boolean;
    isCompacting: boolean;
    isBashRunning: boolean;
    todoPhases?: TodoPhase[];
    contextUsage?: ContextUsage;
    queuedMessageCount?: number;
    queuedMessages?: { followUp: string[]; steering?: string[] };
    followUpMode?: string;
};
// OMP serializes committed calls differently from the agent's live messages.
export type ToolCall = { type: 'toolCall'; partialJson?: string } & (
    | { toolName: string; toolCallId: string; input?: Record<string, unknown> }
    | { name: string; id: string; arguments?: Record<string, unknown> }
);
export type Block = ImageBlock | { type: 'text'; text: string } | ToolCall
    | { type: 'thinking'; summary?: boolean; thinking: string; duration?: number };
export type ToolOutput = {
    content?: string | Block[];
    isError?: boolean;
    details?: { diff?: string; op?: string; phases?: TodoPhase[]; uncommitted?: 'refused' | 'stale'; tokensAfter?: number };
};
export type OmpMessage = ToolOutput & {
    role: string;
    customType?: string;
    usage?: { totalTokens?: number; output?: number };
    timestamp?: number;
    completedAt?: number;
    duration?: number;
    errorMessage?: string;
    toolCallId?: string;
    toolName?: string;
};
export type Cursor = { firstEntryId: string | null; lastEntryId: string | null };
export type RunningTool = {
    toolCallId: string;
    toolName: string;
    args?: Record<string, unknown>;
    partialResult?: ToolOutput;
};
type SubagentStatus = 'pending' | 'running' | 'completed' | 'failed' | 'aborted';
export type SubagentPayload = {
    id?: string;
    agent?: string;
    status?: 'started' | SubagentStatus;
    description?: string;
    parentToolCallId?: string;
    index?: number;
    progress?: {
        id?: string;
        index?: number;
        agent?: string;
        description?: string;
        status?: SubagentStatus;
        currentTool?: string;
        streaming?: { kind: 'thinking' | 'text' | 'call'; tool?: string };
        lastIntent?: string;
        stage?: string;
        resolvedModelIdentity?: string;
        resolvedModel?: string;
        retryState?: { attempt: number };
        durationMs?: number;
        completionPercent?: number;
    };
    event?: { type: string; toolName?: string; intent?: string };
};
export type Update = Partial<RunningTool> & {
    type: string;
    payload?: SubagentPayload;
    message?: OmpMessage | string;
    messageId?: string;
    followUp?: string[];
    web?: { streamId: string; sequence: number };
    assistantMessageEvent?: {
        type: string; contentIndex: number; delta?: string; content?: string;
        block?: Block; toolCall?: ToolCall;
    };
    result?: ToolOutput;
    isError?: boolean;
    isTerminal?: boolean;
    error?: string;
    runningSessionIds?: string[];
    runningSessions?: RunningSession[];
    refreshSessionList?: boolean;
};
export type Snapshot = {
    mode: 'append' | 'replace';
    hasMore: boolean;
    cursor: Cursor;
    context: {
        entryIds: string[]; messages: OmpMessage[]; model?: Model;
        configuredThinkingLevel?: string; todoPhases?: TodoPhase[];
    };
    live: null | {
        cursor: { streamId: string; sequence: number };
        isStreaming: boolean;
        isPromptRunning: boolean;
        isCompacting: boolean;
        streamingMessage: OmpMessage | null;
        streamingMessageId: string | null;
        toolEvents: RunningTool[];
        todoPhases?: TodoPhase[];
    };
};

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export async function request<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
    const response = await fetch(`/api/${path}`, {
        method, signal,
        headers: body && { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
    });
    if (response.status === 204) return undefined as T;
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
        throw new Error(`OMP Web недоступен (${response.status}). Проверьте ${ompUrl}`);
    }
    const data = await response.json();
    if (!response.ok || data.success === false || data.error) {
        throw new Error(data.error || data.message || `OMP Web: HTTP ${response.status}`);
    }
    return data;
}

export function agent<T = unknown>(id: string, command: object, signal?: AbortSignal) {
    return request<{ data: T }>(`agent/${encodeURIComponent(id)}`, 'POST', command, signal);
}

export function getContext(id: string, cursor: Cursor | undefined, signal: AbortSignal) {
    const query = new URLSearchParams({ sync: '1', includePreCompaction: '1' });
    if (cursor) query.set('cursor', JSON.stringify(cursor));
    return request<Snapshot>(`sessions/${encodeURIComponent(id)}/context?${query}`, 'GET', undefined, signal);
}
