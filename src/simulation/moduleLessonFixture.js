import { Building, BuildingModule, Lot, Process, Product, Inventory, Ship } from '@influenceth/sdk';
import SIMULATION_CONFIG from './simulationConfig';

export function moduleLessonLots() {
  const inputs = BuildingModule.TYPES.WAREHOUSE_CAPACITY.inputs;
  return Object.fromEntries([0, 1].map(index => [Lot.toId(SIMULATION_CONFIG.asteroidId, 1602263 + index), {
    buildingId: SIMULATION_CONFIG.buildingIds[Building.IDS.WAREHOUSE] + index * 100,
    buildingType: Building.IDS.WAREHOUSE, buildingStatus: Building.CONSTRUCTION_STATUSES.OPERATIONAL,
    entityName: index ? 'Training Supply Depot' : 'Training Warehouse',
    leaseTerm: 365 * 86400, leaseRate: 0,
    inventoryContents: { 2: Object.fromEntries(Object.entries(inputs).map(([product, amount]) =>
      [product, index ? amount - Math.floor(amount / 2) : Math.floor(amount / 2)])) }
  }]));
}

export function prospectingLessonLots() {
  return { ...moduleLessonLots(), [Lot.toId(SIMULATION_CONFIG.asteroidId, 1602265)]: {
    buildingId: SIMULATION_CONFIG.buildingIds[Building.IDS.EXTRACTOR],
    buildingType: Building.IDS.EXTRACTOR, buildingStatus: Building.CONSTRUCTION_STATUSES.OPERATIONAL,
    entityName: 'Training Extractor', leaseTerm: 365 * 86400, leaseRate: 0,
    inventoryContents: {}
  } };
}

export function productionLessonLots() {
  const lots = moduleLessonLots();
  const requirements = { ...Ship.getConstructionType(Ship.IDS.LIGHT_TRANSPORT).requirements };
  Object.entries(Process.TYPES[SIMULATION_CONFIG.processId].inputs).forEach(([product, amount]) => {
    requirements[product] = (requirements[product] || 0) + amount * 100;
  });
  Object.values(lots).forEach((lot, index) => {
    lot.inventoryContents[2] = Object.fromEntries(Object.entries(requirements).map(([product, amount]) =>
      [product, index ? amount - Math.floor(amount / 2) : Math.floor(amount / 2)]));
  });
  [Building.IDS.REFINERY, Building.IDS.SHIPYARD].forEach((buildingType, index) => {
    lots[Lot.toId(SIMULATION_CONFIG.asteroidId, 1602265 + index)] = {
      buildingId: SIMULATION_CONFIG.buildingIds[buildingType], buildingType,
      buildingStatus: Building.CONSTRUCTION_STATUSES.OPERATIONAL,
      entityName: index ? 'Training Shipyard' : 'Training Refinery',
      leaseTerm: 365 * 86400, leaseRate: 0, inventoryContents: {}
    };
  });
  lots[Lot.toId(SIMULATION_CONFIG.asteroidId, 1602267)] = { leaseTerm: 365 * 86400, leaseRate: 0 };
  return lots;
}

export function inventoryLessonLots() {
  const lots = moduleLessonLots();
  const [origin, destination] = Object.values(lots);
  const capacity = BuildingModule.getCapabilities({ buildingType: Building.IDS.WAREHOUSE, legacyEligible: false })
    .inventories[Inventory.IDS.WAREHOUSE_PRIMARY];
  const product = Product.TYPES[Product.IDS.CEMENT];
  const units = Math.floor(Math.min(capacity.massConstraint / product.massPerUnit, capacity.volumeConstraint / product.volumePerUnit) * 1.25);
  origin.inventoryContents[2] = { [Product.IDS.CEMENT]: units };
  destination.inventoryContents[2] = {};
  return lots;
}
