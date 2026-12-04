import { applyTrainingTiming } from './productionTiming';
import { BuildingModule, Process, Processor, SourceAllocation } from '@influenceth/sdk';
import { recipeInputs } from '../lib/processSources';
import { getProcessTimes } from '../lib/moduleProduction';
import { findTrainingLot, changeTrainingInventory } from './inventoryLedger';

export const productionTransactionKeys = ['ProcessProductsStart', 'ProcessProductsFinish'];

export function applyProductionTransaction(simulation, key, vars, now, options = {}) {
  const next = JSON.parse(JSON.stringify(simulation));
  const lot = findTrainingLot(next, vars.processor);
  if (!lot) throw new Error('Choose a training production building.');
  const slot = Number(vars.processor_slot);
  lot.processJobs ||= {};
  const job = lot.processJobs[slot];
  const actionId = `production-${vars.processor.id}-${slot}`;
  if (key === 'ProcessProductsFinish') {
    if (!job) throw new Error('This job has already finished.');
    if (job.finishTime > now) throw new Error('Production is still in progress.');
    changeTrainingInventory(next, job.destination, job.destinationSlot, job.outputs, 1);
    delete lot.processJobs[slot];
    next.actionItems = (next.actionItems || []).filter(item => item.id !== actionId);
    return next;
  }
  if (job) throw new Error('This production line is already in use.');
  if (lot.moduleInstallation) throw new Error('Finish or cancel the module installation first.');
  const layout = lot.moduleLayout || BuildingModule.getInitialLayout(lot.buildingType, { legacyEligible: false });
  const capabilities = BuildingModule.getCapabilities({ buildingType: lot.buildingType, layout });
  const processorType = Number(Object.keys(capabilities.processorSlots).find(type =>
    capabilities.processorSlots[type].includes(slot)));
  const process = Process.TYPES[vars.process];
  if (!process || process.processorType !== processorType) throw new Error('Choose an available production line.');
  const requirements = recipeInputs(process.inputs, vars.recipes);
  SourceAllocation.validate(vars.sources, requirements);
  changeTrainingInventory(next, vars.destination, vars.destination_slot, [], 1);
  vars.sources.forEach(source => changeTrainingInventory(next, source.inventory, source.slot, source.items, -1));
  const times = getProcessTimes({ processId: vars.process, amount: vars.recipes,
    bonus: options.processingBonus || 1, timeAcceleration: options.timeAcceleration || 24,
    modules: { enabled: true, layout } });
  const outputs = Process.getOutputs(vars.process, vars.recipes, vars.target_output, options.secondaryBonus || 1)
    .map(({ id, amount }) => ({ product: id, amount }));
  const timing = options.getTiming ? options.getTiming({ facility: vars.processor, sources: vars.sources, destination: vars.destination, destinationSlot: vars.destination_slot, outputs, duration: times.setup + times.processing }) : { finishTime: now + times.setup + times.processing };
  const { finishTime } = timing;
  applyTrainingTiming(next, timing);
  lot.processJobs[slot] = { slot, processorType, status: Processor.STATUSES.RUNNING,
    runningProcess: vars.process, recipes: vars.recipes, outputProduct: vars.target_output,
    destination: vars.destination, destinationSlot: vars.destination_slot, finishTime, outputs };
  next.actionItems ||= [];
  next.actionItems.push({ id: actionId, hash: actionId, hiddenBy: [], unresolvedFor: [vars.caller_crew],
    entities: [vars.processor, vars.destination, ...vars.sources.map(source => source.inventory)],
    data: {}, event: { name: 'MaterialProcessingStarted', event: 'MaterialProcessingStartedV2', timestamp: now,
      returnValues: { processor: vars.processor, processorSlot: slot, callerCrew: vars.caller_crew,
        destination: vars.destination, destinationSlot: vars.destination_slot, sources: vars.sources,
        process: vars.process, recipes: vars.recipes, targetOutput: vars.target_output, finishTime } } });
  next.taskReadyAt = Math.max(next.taskReadyAt || 0, finishTime);
  return next;
}
