import {
  mergeDiscoveredRuntimeModels,
  openRouterDiscoveryCatalogUrl,
  type AgentKind,
  type CustomProviderConfig,
} from '@cindy/model-providers';

export interface ApplySelectedModelRefreshResult {
  config: CustomProviderConfig;
  removed: { agent: AgentKind; modelId: string }[];
  goneIds: string[];
  addedIds: string[];
}

export function applySelectedModelRefresh(
  current: CustomProviderConfig,
  request: CustomProviderConfig,
  selectedIds: readonly string[],
  removeIdsByAgent: Partial<Record<AgentKind, string[]>> = {},
  upstreamIdsByAgent: Partial<Record<AgentKind, string[]>> = {},
): ApplySelectedModelRefreshResult {
  if ((current.auth?.method ?? 'apiKey') !== (request.auth?.method ?? 'apiKey')) {
    throw new Error('connection_changed');
  }
  const chosen = new Set(selectedIds);
  const next = structuredClone(current);
  const addedIds = new Set<string>();

  for (const [key, draft] of Object.entries(request.runtimes)) {
    const agent = key as AgentKind;
    const runtime = next.runtimes[agent];
    if (!draft) continue;
    if (!runtime
      || runtime.baseUrl !== draft.baseUrl
      || runtime.wireProtocol !== draft.wireProtocol
      || runtime.requestPath !== draft.requestPath
      || runtime.modelsUrl !== draft.modelsUrl) {
      throw new Error('connection_changed');
    }
    const existingIds = new Set(runtime.models.map((model) => model.id));
    const upstream = new Set(upstreamIdsByAgent[agent] ?? draft.models.map((model) => model.id));
    const picked = draft.models.filter((model) => chosen.has(model.id) && upstream.has(model.id));
    const catalogUrl = openRouterDiscoveryCatalogUrl(runtime.baseUrl, runtime.modelsUrl);
    runtime.models = mergeDiscoveredRuntimeModels(runtime.models, picked, false, Boolean(catalogUrl)).map((model) => {
      const { missingUpstream: _missing, ...rest } = model;
      if (!upstream.has(model.id)) return model.listedUpstream ? { ...rest, listedUpstream: true as const } : rest;
      return !rest.nameExplicit && !rest.route ? { ...rest, listedUpstream: true as const } : rest;
    });
    for (const model of runtime.models) {
      if (!existingIds.has(model.id)) addedIds.add(model.id);
    }
  }

  const removed: { agent: AgentKind; modelId: string }[] = [];
  for (const agentKey of Object.keys(removeIdsByAgent)) {
    const agent = agentKey as AgentKind;
    const runtime = next.runtimes[agent];
    if (!runtime) continue;
    const removeSet = new Set(removeIdsByAgent[agent] ?? []);
    const upstream = new Set(upstreamIdsByAgent[agent] ?? []);
    runtime.models = runtime.models.filter((model) => {
      if (!removeSet.has(model.id) || upstream.has(model.id)
        || model.listedUpstream !== true || model.route || model.nameExplicit) return true;
      removed.push({ agent, modelId: model.id });
      return false;
    });
  }
  const remaining = new Set(Object.values(next.runtimes).flatMap(
    (runtime) => runtime?.models.map((model) => model.id) ?? [],
  ));
  const goneIds = [...new Set(removed.map(({ modelId }) => modelId))].filter((id) => !remaining.has(id));
  return { config: next, removed, goneIds, addedIds: [...addedIds] };
}
