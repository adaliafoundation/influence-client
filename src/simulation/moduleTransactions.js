import { applyDeliveryTransaction, createTrainingDelivery } from './deliveryTransactions';
import { getModuleRemovalRestriction } from '../lib/moduleRemoval';
import { applyTrainingTiming, trainingEntity } from './productionTiming';
import { findTrainingLot, changeTrainingInventory } from './inventoryLedger';
import { BuildingModule, SourceAllocation } from '@influenceth/sdk';

export const moduleTransactionKeys = ['ModuleInstallStart', 'ModuleInstallFinish', 'ModuleInstallCancel', 'ModuleDismantle', 'ReceiveDelivery'];

// The training ledger uses plain data so it can be saved and resumed locally.
export function applyModuleTransaction(simulation, key, vars, now, options = {}) {
  const next = JSON.parse(JSON.stringify(simulation));
  const findLot = entity => findTrainingLot(next, entity);
  const change = (entity, slot, items, sign) => changeTrainingInventory(next, entity, slot, items, sign);
  if (key === 'ReceiveDelivery') return applyDeliveryTransaction(simulation, key, vars, now, options);
  const lot = findLot(vars.building);
  if (!lot) throw new Error('Choose a training building.');
  const layout = lot.moduleLayout || BuildingModule.getInitialLayout(lot.buildingType, { legacyEligible: false });
  lot.moduleLayout = layout;
  const pending = lot.moduleInstallation;
  if (key === 'ModuleInstallStart') {
    if (pending) throw new Error('An installation is already in progress.');
    if (['processJobs', 'extractionJobs', 'assemblyJobs'].some(key => Object.keys(lot[key] || {}).length)) {
      throw new Error('Finish all building jobs before installing a module.');
    }
    const type = Object.keys(BuildingModule.IDS).find(type => BuildingModule.IDS[type] === Number(vars.module_type));
    const quote = BuildingModule.getInstallationQuote({ buildingType: lot.buildingType, layout, moduleType: type, slot: vars.slot,
      bonusFixed64: BigInt(Math.floor((options.constructionBonus || 1) * 2 ** 32)), timeAcceleration: options.timeAcceleration || 24 });
    const requirements = Object.entries(quote.requirements).map(([product, amount]) => ({ product: Number(product), amount }));
    SourceAllocation.validate(vars.sources, requirements);
    vars.sources.forEach(source => change(source.inventory, source.slot, source.items, -1));
    const timing = options.getTiming ? options.getTiming({ facility: vars.building, sources: vars.sources, duration: Number(quote.duration) })
      : { finishTime: now + Number(quote.duration), arrivalTime: now };
    lot.moduleNonce = (lot.moduleNonce || 0) + 1;
    lot.inventoryContents ||= {};
    lot.inventoryContents[BuildingModule.getMaterialsSlot(vars.slot)] = { ...quote.requirements };
    lot.moduleInstallation = { ...quote.module, operationId: String(lot.moduleNonce), finishTime: timing.finishTime, arrivalTime: timing.arrivalTime };
    applyTrainingTiming(next, timing);
    const actionId = `module-install-${vars.building.id}-${lot.moduleNonce}`;
    next.actionItems ||= [];
    next.actionItems.push({ id: actionId, hash: actionId, entities: [vars.building], hiddenBy: [],
      unresolvedFor: [vars.caller_crew], data: { building: trainingEntity(next, vars.building) },
      event: { name: 'ModuleInstallationStarted', event: 'ModuleInstallationStarted', timestamp: now,
        returnValues: { building: vars.building, callerCrew: vars.caller_crew, sources: vars.sources,
          installation: lot.moduleInstallation, operationId: lot.moduleInstallation.operationId, finishTime: timing.finishTime } } });
    return next;
  }
  if (key === 'ModuleInstallFinish' || key === 'ModuleInstallCancel') {
    if (!pending || pending.operationId !== String(vars.operation_id)) throw new Error('This installation is no longer current.');
    next.actionItems = (next.actionItems || []).filter(item => item.id !== `module-install-${vars.building.id}-${pending.operationId}`);
  }
  if (key === 'ModuleInstallFinish') {
    if (pending.finishTime > now) throw new Error('Installation is still in progress.');
    layout.modules.push({ slot: pending.slot, type: pending.type, virtual: false, materials: { ...pending.materials } });
    const inventories = trainingEntity(next, vars.building).Inventories;
    lot.inventoryContents ||= {};
    inventories.forEach(inventory => { lot.inventoryContents[inventory.slot] ||= {}; });
    lot.moduleInstallation = null;
    return next;
  }
  const module = key === 'ModuleInstallCancel' ? { ...pending, virtual: false } : layout.modules.find(module => module.slot === vars.slot);
  if (!module) throw new Error('This module has already been removed.');
  if (key === 'ModuleDismantle' && pending) throw new Error('Resolve the pending installation first.');
  if (key === 'ModuleDismantle') {
    const restriction = getModuleRemovalRestriction({ building: trainingEntity(next, vars.building),
      state: { enabled: true, layout }, module, bonuses: options.inventoryBonuses || { mass: 1, volume: 1 }, now });
    if (restriction) throw new Error(restriction);
  }
  const materialSlot = BuildingModule.getMaterialsSlot(module.slot);
  const recovery = BuildingModule.getRecovery({ ...module, materials: lot.inventoryContents?.[materialSlot] }, { bonusFixed64: BigInt(Math.floor((options.recoveryBonus || 1) * 2 ** 32)) });
  const outputs = Object.entries(recovery).map(([product, amount]) => ({ product: Number(product), amount }));
  const timing = options.getTiming ? options.getTiming({ facility: vars.building,
    destination: module.virtual ? undefined : vars.destination, destinationSlot: vars.destination_slot, outputs,
    recovery: key === 'ModuleInstallCancel' ? 'cancel' : 'dismantle', arrivalTime: pending?.arrivalTime })
    : { finishTime: Math.max(now, pending?.arrivalTime || 0) + 60 };
  applyTrainingTiming(next, timing);
  if (!module.virtual) {
    change(vars.destination, vars.destination_slot, [], 1);
    createTrainingDelivery(next, { origin: vars.building, originSlot: 0, destination: vars.destination,
      destinationSlot: vars.destination_slot, contents: outputs, finishTime: timing.finishTime, callerCrew: vars.caller_crew }, now);
  }
  if (!module.virtual) delete lot.inventoryContents[materialSlot];
  if (key === 'ModuleInstallCancel') lot.moduleInstallation = null;
  else layout.modules = layout.modules.filter(item => item.slot !== vars.slot);
  return next;
}
