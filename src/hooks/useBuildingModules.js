import { useMemo } from 'react';
import { useQuery, useQueries } from '@tanstack/react-query';
import { BuildingModule, Entity } from '@influenceth/sdk';
import { appConfig } from '~/appConfig';
import useConstants from './useConstants';
import useSession from './useSession';
import useSimulationState from './useSimulationState';

function useModuleReadContext() {
  const { provider, chainId } = useSession(false);
  const simulation = useSimulationState();
  const { data: enabled } = useConstants('BUILDING_MODULES_ENABLED');
  return { provider, chainId, simulation, enabled, dispatcher: appConfig.get('Starknet.Address.dispatcher') };
}

function queryOptions(building, { provider, chainId, simulation, enabled, dispatcher }) {
  const buildingType = building?.Building?.buildingType;
  return {
    queryKey: ['buildingModules', chainId, dispatcher, building?.id, buildingType, !!enabled, !!simulation],
    enabled: !!(enabled && provider && building?.id && BuildingModule.BUILDINGS[buildingType] && !simulation),
    queryFn: async () => BuildingModule.decodeState(await provider.callContract(BuildingModule.getReadCall({
      dispatcher, building: { label: Entity.IDS.BUILDING, id: building.id }
    })), buildingType),
    refetchInterval: 15000
  };
}

function simulatedState(building, simulation) {
  const buildingType = building?.Building?.buildingType;
  const lot = simulation && Object.values(simulation.lots || {}).find(lot => lot.buildingId === building?.id);
  return lot && BuildingModule.BUILDINGS[buildingType] ? {
    enabled: true, layout: lot.moduleLayout || BuildingModule.getInitialLayout(buildingType, { legacyEligible: false }),
    pending: lot.moduleInstallation || null
  } : null;
}

export function useBuildingModuleStates(buildings) {
  const context = useModuleReadContext();
  const unique = [...new Map(buildings.map(building => [`${building?.label}:${building?.id}`, building])).values()];
  const queries = useQueries({ queries: unique.map(building => queryOptions(building, context)) });
  return buildings.map(building => {
    const index = unique.findIndex(item => item?.id === building?.id && item?.label === building?.label);
    const simulated = simulatedState(building, context.simulation);
    return { ...queries[index], data: simulated || queries[index].data,
      modulesEnabled: !!(context.enabled && building?.Building),
      error: simulated ? null : queries[index].error };
  });
}

export default function useBuildingModules(building) {
  const context = useModuleReadContext();
  const query = useQuery(queryOptions(building, context));
  const simulated = useMemo(() => simulatedState(building, context.simulation),
    [building?.id, building?.Building?.buildingType, context.simulation]);
  if (simulated) return { ...query, isFetching: false, error: null, data: simulated };
  return { ...query, modulesEnabled: !!(context.enabled && BuildingModule.BUILDINGS[building?.Building?.buildingType]) };
}
