import { BuildingModule, Dock, Exchange, Inventory, Processor, Station } from '@influenceth/sdk';

export function withBuildingCapabilities(building, state) {
  if (!building || !state?.enabled) return building;
  const capabilities = BuildingModule.getCapabilities({ buildingType: state.layout.buildingType, layout: state.layout });
  const processors = Object.entries(capabilities.processorSlots).flatMap(([type, slots]) =>
    Number(type) === Processor.IDS.DRY_DOCK ? [] : slots.map(slot =>
      building.Processors?.find(item => item.slot === slot && item.processorType === Number(type))
        || { slot, processorType: Number(type), status: 0 }));
  const dockSlots = capabilities.processorSlots[Processor.IDS.DRY_DOCK] || [];
  return { ...building, _modules: state, _capabilities: capabilities,
    Inventories: building.Inventories?.map(inventory => ({ ...inventory,
      _moduleCapacity: capabilities.inventories[inventory.inventoryType] })),
    Processors: processors,
    Extractors: capabilities.extractorSlots.map(slot => building.Extractors?.find(item => item.slot === slot)
      || { slot, extractorType: 1, status: 0 }),
    DryDocks: dockSlots.map(slot => building.DryDocks?.find(item => item.slot === slot)
      || { slot, dryDockType: 1, status: 0 })
  };
}

export function getNominalInventoryCapacity(inventory, bonuses) {
  const config = Inventory.getType(inventory?.inventoryType, bonuses);
  if (!config) return null;
  const capacity = inventory._moduleCapacity;
  if (!capacity) return config;
  return { ...config,
    massConstraint: Math.floor(capacity.massConstraint * (bonuses?.mass ?? 1)),
    volumeConstraint: Math.floor(capacity.volumeConstraint * (bonuses?.volume ?? 1))
  };
}

export function getInventoryDisplayCapacity(inventory, bonuses) {
  const config = getNominalInventoryCapacity(inventory, bonuses);
  if (!config) return {};
  const filled = Inventory.getFilledCapacity(inventory.inventoryType, bonuses);
  return { ...config,
    filledMass: inventory._moduleCapacity ? config.massConstraint : filled.filledMass,
    filledVolume: inventory._moduleCapacity ? config.volumeConstraint : filled.filledVolume
  };
}

export const getDockCapacity = entity => entity?._capabilities?.dock?.capacity
  ?? Dock.TYPES[entity?.Dock?.dockType]?.cap ?? 0;

export const getStationCapacity = entity => entity?._capabilities?.station?.capacity
  ?? Station.TYPES[entity?.Station?.stationType]?.cap ?? 0;

export const getExchangeProductCapacity = entity => entity?._capabilities?.exchange?.productCapacity
  ?? Exchange.TYPES[entity?.Exchange?.exchangeType]?.productCap ?? 0;

export const getDockGroundDelay = entity => Math.max(0, entity.Dock.dockedShips - getDockCapacity(entity) / 2)
  * Dock.TYPES[entity.Dock.dockType].delayPerShip * (entity?._capabilities?.dock?.delayMultiplier ?? 1);

export function getStationEfficiency(station, limits) {
  if (!limits || !station?.stationType || !station.population) return Station.Component.getEfficiency(station);
  const efficiency = Station.TYPES[station.stationType].efficiency;
  const softCap = limits.capacity * limits.crowdingThreshold;
  if (efficiency <= 1 || station.population <= softCap) return efficiency;
  return efficiency - (efficiency - 1) * (Math.min(station.population, limits.capacity) - softCap) / (limits.capacity - softCap);
}
