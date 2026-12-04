import useBuildingModules from './useBuildingModules';
import { withBuildingCapabilities } from '~/lib/buildingCapabilities';
import { Asteroid, Entity, Lot } from '@influenceth/sdk';
import useInventoryV2 from './useInventoryV2';
import { getSourceArrivals } from '~/lib/sourceArrivals';

export default function useSourceArrivals({ supplies, asteroidId, lotId, crew, now, travelBonus, distanceBonus, destination, destinationSlot, outputs }) {
  const inventoryV2 = useInventoryV2();
  const destinationModules = useBuildingModules(destination);
  try {
    if (destinationModules.error || (destinationModules.modulesEnabled && destination && !destinationModules.data)) throw new Error('Checking destination capacity.');
    return { ...getSourceArrivals({ sources: supplies.sources, entities: supplies.entities,
      bonuses: crew?._inventoryBonuses, now, inventoryV2,
      destination: withBuildingCapabilities(destination, destinationModules.data), destinationSlot, outputs,
      getTrip: entity => {
        const sourceLot = entity.Location?.locations?.find(location => location.label === Entity.IDS.LOT)?.id;
        if (!sourceLot || !lotId) throw new Error('Waiting for source location details.');
        return { distance: Asteroid.getLotDistance(asteroidId, Lot.toIndex(sourceLot), Lot.toIndex(lotId)),
          travel: Asteroid.getLotTravelTimeReal(asteroidId, Lot.toIndex(sourceLot), Lot.toIndex(lotId),
            travelBonus, distanceBonus, crew?._timeAcceleration) };
      } }), error: null };
  } catch (error) {
    return { arrivals: [], outputHandling: 0, distance: 0, duration: 0, error: 'Unable to calculate material handling and transport. Check the selected inventories.' };
  }
}
