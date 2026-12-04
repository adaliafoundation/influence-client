import { BuildingModule, Inventory } from '@influenceth/sdk';

const names = { EFFICIENCY: 'Efficiency module', LINE: 'Additional line', CHANGEOVER: 'Rapid changeover',
  CAPACITY: 'Capacity expansion', ASSEMBLY_LINE: 'Assembly line', DRY_DOCK: 'Dry dock',
  TRAFFIC_CONTROL: 'Traffic control', COMMUNAL_FACILITIES: 'Communal facilities' };
const descriptions = {
  EFFICIENCY: 'Increase the speed of the building’s operation. The improvement applies across all of its lines, including any you add later.',
  LINE: 'Run another independent job alongside the building’s existing operation. Each line retains its own progress.',
  CHANGEOVER: 'Reduce setup time across the building’s production lines, making shorter runs and recipe changes more practical.',
  CAPACITY: 'Expand this facility’s capacity without taking another lot. Each expansion contributes to the building’s total capacity.',
  ASSEMBLY_LINE: 'Add an independent assembly job alongside the building’s existing operation.',
  DRY_DOCK: 'Build another ship in parallel in a separate dry dock.',
  TRAFFIC_CONTROL: 'Coordinate arrivals and departures to reduce congestion delays when ships dock and undock.',
  COMMUNAL_FACILITIES: 'Support a larger population before crowding starts to reduce the habitat’s crew productivity benefit.'
};
export const getModuleName = type => type === 'EXTRACTOR_LINE' ? 'Additional extraction line'
  : type === 'WAREHOUSE_CAPACITY' ? 'Warehouse capacity'
  : type === 'TANK_FARM_CAPACITY' ? 'Tank capacity' : names[BuildingModule.getType(type).kind];
export const getModuleDescription = type => descriptions[BuildingModule.getType(type).kind];
export const getModuleTypes = buildingType => Object.entries(BuildingModule.TYPES)
  .filter(([, module]) => module.buildingTypes.includes(buildingType)).map(([type]) => type);
export const getModuleCapabilities = layout => BuildingModule.getCapabilities({ buildingType: layout.buildingType, layout });

// Percentages compare module capability to the new building baseline, excluding crew bonuses.
export function getBuildingModuleMetrics(layout) {
  const caps = getModuleCapabilities(layout);
  const base = getModuleCapabilities(BuildingModule.getInitialLayout(layout.buildingType, { legacyEligible: false }));
  const metrics = [];
  const add = (key, label, value, unit = '') => metrics.push({ key, label, value, formatted: `${Number(value.toFixed(2)).toLocaleString()}${unit}` });
  if (caps.extractorSlots.length || Object.keys(caps.processorSlots).length) {
    add('speed', 'Processing speed', 100 * caps.productionRate.numerator / caps.productionRate.denominator
      / (base.productionRate.numerator / base.productionRate.denominator), '%');
    if (caps.extractorSlots.length) add('extraction', 'Extraction lines', caps.extractorSlots.length);
    Object.entries(caps.processorSlots).forEach(([type, slots]) => add(`processor-${type}`,
      type === '5' ? 'Dry docks' : 'Production lines', slots.length));
    if (caps.setupDivisor !== 1 || base.setupDivisor !== 1) add('setup', 'Setup time', 100 / caps.setupDivisor, '%');
  }
  if (caps.dock) { add('dock', 'Docking capacity', caps.dock.capacity); add('congestion', 'Congestion delay', caps.dock.delayMultiplier * 100, '%'); }
  if (caps.station) { add('crew', 'Crew capacity', caps.station.capacity); add('crowding', 'Crowding starts at', caps.station.crowdingThreshold * 100, '%'); }
  if (caps.exchange) add('products', 'Products traded', caps.exchange.productCapacity);
  Object.entries(caps.inventories).forEach(([type, inventory]) => {
    add(`mass-${type}`, inventory.inventoryType === Inventory.IDS.TANK_FARM_PRIMARY ? 'Tank mass capacity' : 'Storage mass capacity', inventory.massConstraint / 1e9, ' t');
    add(`volume-${type}`, 'Storage volume', inventory.volumeConstraint / 1e6, ' m³');
  });
  return metrics;
}

export function getModulePreview(layout, type, slot) {
  const module = BuildingModule.getType(type);
  const count = layout.modules.filter(item => item.type === type).length;
  if (count >= module.max || !slot) return null;
  const next = { ...layout, modules: [...layout.modules, { slot, type, virtual: false}] };
  return getBuildingModuleMetrics(next);
}
