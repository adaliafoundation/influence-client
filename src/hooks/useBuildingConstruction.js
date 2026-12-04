import { useMemo } from 'react';
import { Building, BuildingModule } from '@influenceth/sdk';
import useConstants from './useConstants';
import useSimulationEnabled from './useSimulationEnabled';

export default function useBuildingConstruction(buildingType) {
  const { data: enabled } = useConstants('BUILDING_MODULES_ENABLED');
  const simulation = useSimulationEnabled();
  return useMemo(() => !buildingType ? null : enabled || simulation
    ? BuildingModule.getConstructionType(buildingType) : Building.CONSTRUCTION_TYPES[buildingType], [buildingType, enabled, simulation]);
}
