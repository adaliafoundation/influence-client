import { applyTrainingTiming } from './productionTiming';
import { BuildingModule, DryDock, Entity, Processor, Ship, SourceAllocation } from '@influenceth/sdk';
import { recipeInputs } from '../lib/processSources';
import { getAssemblyTimes } from '../lib/moduleProduction';
import { findTrainingLot, changeTrainingInventory } from './inventoryLedger';
import SIMULATION_CONFIG from './simulationConfig';

export const assemblyTransactionKeys = ['AssembleShipStart', 'AssembleShipFinish'];

export function applyAssemblyTransaction(simulation, key, vars, now, options = {}) {
  const next = JSON.parse(JSON.stringify(simulation));
  const lot = findTrainingLot(next, vars.dry_dock);
  if (!lot) throw new Error('Choose a training shipyard.');
  lot.assemblyJobs ||= {};
  const slot = Number(vars.dry_dock_slot);
  const job = lot.assemblyJobs[slot];
  const actionId = `assembly-${vars.dry_dock.id}-${slot}`;
  if (key === 'AssembleShipFinish') {
    if (!job) throw new Error('This ship has already finished.');
    if (job.finishTime > now) throw new Error('Assembly is still in progress.');
    const destination = vars.destination?.label === Entity.IDS.LOT ? next.lots[vars.destination.id] : findTrainingLot(next, vars.destination);
    if (!destination || destination.shipId) throw new Error('Choose an empty training destination.');
    destination.shipId = job.outputShip.id;
    destination.shipType = job.shipType;
    destination.inventoryContents ||= {};
    const config = Ship.TYPES[job.shipType];
    destination.inventoryContents[config.cargoSlot] ||= {};
    destination.inventoryContents[config.propellantSlot] ||= {};
    delete lot.assemblyJobs[slot];
    next.actionItems = (next.actionItems || []).filter(item => item.id !== actionId);
    return next;
  }
  if (job) throw new Error('This assembly dock is already in use.');
  if (lot.moduleInstallation) throw new Error('Finish or cancel the module installation first.');
  const layout = lot.moduleLayout || BuildingModule.getInitialLayout(lot.buildingType, { legacyEligible: false });
  const slots = BuildingModule.getCapabilities({ buildingType: lot.buildingType, layout }).processorSlots[Processor.IDS.DRY_DOCK] || [];
  if (!slots.includes(slot)) throw new Error('Choose an available assembly dock.');
  const recipe = Ship.getConstructionType(vars.ship_type);
  if (!recipe) throw new Error('Choose a constructible ship.');
  SourceAllocation.validate(vars.sources, recipeInputs(recipe.requirements));
  vars.sources.forEach(source => changeTrainingInventory(next, source.inventory, source.slot, source.items, -1));
  const times = getAssemblyTimes({ shipType: vars.ship_type, bonus: options.assemblyBonus || 1,
    timeAcceleration: options.timeAcceleration || 24, modules: { enabled: true, layout } });
  const timing = options.getTiming ? options.getTiming({ facility: vars.dry_dock, sources: vars.sources, duration: times.setup + times.processing }) : { finishTime: now + times.setup + times.processing };
  const { finishTime } = timing;
  applyTrainingTiming(next, timing);
  const outputShip = { label: Entity.IDS.SHIP, id: SIMULATION_CONFIG.shipId + (next.shipNonce || 0) };
  next.shipNonce = (next.shipNonce || 0) + 1;
  lot.assemblyJobs[slot] = { slot, dryDockType: DryDock.IDS.BASIC, status: DryDock.STATUSES.RUNNING,
    shipType: vars.ship_type, outputShip, finishTime };
  next.actionItems ||= [];
  next.actionItems.push({ id: actionId, hash: actionId, hiddenBy: [], unresolvedFor: [vars.caller_crew],
    entities: [vars.dry_dock, outputShip, ...vars.sources.map(source => source.inventory)], data: {},
    event: { name: 'ShipAssemblyStarted', event: 'ShipAssemblyStartedV2', timestamp: now,
      returnValues: { dryDock: vars.dry_dock, dryDockSlot: slot, callerCrew: vars.caller_crew,
        sources: vars.sources, ship: outputShip, shipType: vars.ship_type, finishTime } } });
  next.taskReadyAt = Math.max(next.taskReadyAt || 0, finishTime);
  return next;
}
