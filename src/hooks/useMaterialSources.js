import { useQueries } from '@tanstack/react-query';
import { useBuildingModuleStates } from './useBuildingModules';
import { entityQueryOptions } from './useEntity';
import { withBuildingCapabilities } from '~/lib/buildingCapabilities';
import { allocateSupplies } from '~/lib/processSources';
import { sumSelectedItems } from '~/lib/inventorySelection';

const useMaterialSources = (requirements, selections) => {
  const queries = useQueries({ queries: selections.map(entityQueryOptions) });
  const moduleQueries = useBuildingModuleStates(queries.map(query => query.data));
  const loading = queries.some(query => query.isPending) || moduleQueries.some(query => query.modulesEnabled && !query.data && !query.error);
  const error = queries.find(query => query.error)?.error || moduleQueries.find(query => query.error)?.error;
  const entities = queries.map((query, index) => withBuildingCapabilities(query.data, moduleQueries[index].data));
  const inventories = selections.map((selection, index) => ({
    inventory: { label: selection.label, id: selection.id }, slot: selection.slot,
    contents: entities[index]?.Inventories?.find(inventory => inventory.slot === selection.slot)?.contents || [],
    items: selection.items
  }));
  const requested = requirements || sumSelectedItems(selections);
  const allocation = allocateSupplies(requested, inventories);
  const activeEntities = entities.filter((entity, index) => entity && allocation.sources.some(source =>
    source.inventory.label === selections[index].label && source.inventory.id === selections[index].id && source.slot === selections[index].slot));
  return { ...allocation, loading, error, entities, activeEntities,
    ready: !loading && !error && requested.length > 0 && allocation.missing.length === 0 };
};

export default useMaterialSources;
