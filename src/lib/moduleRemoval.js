import { Building, BuildingModule, Inventory } from '@influenceth/sdk';
import { getInventoryLogistics, hasInventoryObligations } from './inventoryLogistics';

export function getDemolitionModuleRestriction(query) {
  if (query.error) return 'Unable to check building modules.';
  if (query.modulesEnabled && !query.data) return 'Checking building modules…';
  if (query.data?.enabled && (query.data.pending || query.data.layout.modules.length)) {
    return 'Remove all modules and resolve the pending installation before demolition.';
  }
  return null;
}

export function getModuleInstallationRestriction(building) {
  if (['Extractors', 'Processors', 'DryDocks'].some(key => building[key]?.some(item => item.status > 0))) {
    return 'Finish all building jobs before installing a module.';
  }
  return null;
}

export function getModuleRemovalRestriction({ building, state, module, bonuses, now }) {
  if (!state?.enabled) return 'Checking building modules…';
  if (state.pending) return 'Finish or cancel the pending installation first.';
  if (!state.layout.modules.some(item => item.slot === module.slot)) return 'This module is no longer installed.';
  const next = BuildingModule.getCapabilities({ buildingType: state.layout.buildingType,
    layout: { ...state.layout, modules: state.layout.modules.filter(item => item.slot !== module.slot) } });
  if (next.extractorSlots.length || Object.keys(next.processorSlots).length) {
    if (['Extractors', 'Processors', 'DryDocks'].some(key => building[key]?.some(item => item.status > 0))) {
      return 'Finish all building jobs before removing a module.';
    }
  }
  const recipe = BuildingModule.getType(module.type);
  if ([Building.IDS.WAREHOUSE, Building.IDS.TANK_FARM].includes(recipe.hostType)) {
    const type = recipe.hostType === Building.IDS.WAREHOUSE ? Inventory.IDS.WAREHOUSE_PRIMARY : Inventory.IDS.TANK_FARM_PRIMARY;
    const inventory = building.Inventories?.find(item => item.inventoryType === type);
    if (!inventory || !bonuses) return 'Checking storage capacity…';
    if (hasInventoryObligations({ ...inventory, _logistics: getInventoryLogistics(building, inventory.slot) }, now, true)) {
      return 'Resolve deliveries, orders, and handling before reducing storage.';
    }
    const capacity = next.inventories[type];
    if (inventory.mass > Math.floor((capacity?.massConstraint || 0) * bonuses.mass)
      || inventory.volume > Math.floor((capacity?.volumeConstraint || 0) * bonuses.volume)) {
      return 'Move goods out until they fit in the remaining storage.';
    }
  }
  if (next.dock && (building.Dock?.dockedShips > next.dock.capacity || building.Dock?.readyAt > now)) {
    return 'Clear excess docked ships and finish dock handling first.';
  }
  if (next.exchange && building.Exchange?.allowedProducts?.length > next.exchange.productCapacity) {
    return 'Reduce the marketplace product list before removing this module.';
  }
  if (next.station && building.Station?.population > next.station.capacity) {
    return 'Move crewmates out until they fit in the remaining habitat.';
  }
  return null;
}
