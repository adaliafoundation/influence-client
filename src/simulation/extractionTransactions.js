import { applyTrainingTiming } from './productionTiming';
import { Asteroid, BuildingModule, Claim, Deposit, Entity, Extractor, Lot, Mining } from '@influenceth/sdk';
import { getModuleEffectiveBonus } from '../lib/moduleProduction';
import { findTrainingLot, changeTrainingInventory } from './inventoryLedger';

export const extractionTransactionKeys = ['FlexibleExtractResourceStart', 'ExtractResourceStart', 'BaselineExtractResourceStart', 'ExtractResourceFinish'];

export function applyExtractionTransaction(simulation, key, vars, now, options = {}) {
  const next = JSON.parse(JSON.stringify(simulation));
  const lot = findTrainingLot(next, vars.extractor);
  if (!lot) throw new Error('Choose a training extractor.');
  lot.extractionJobs ||= {};
  const slot = Number(vars.extractor_slot);
  const job = lot.extractionJobs[slot];
  const actionId = `extraction-${vars.extractor.id}-${slot}`;
  if (key === 'ExtractResourceFinish') {
    if (!job) throw new Error('This extraction has already finished.');
    if (job.finishTime > now) throw new Error('Extraction is still in progress.');
    changeTrainingInventory(next, job.destination, job.destinationSlot, [{ product: job.outputProduct, amount: job.yield }], 1);
    delete lot.extractionJobs[slot];
    next.actionItems = (next.actionItems || []).filter(item => item.id !== actionId);
    return next;
  }
  if (job) throw new Error('This extraction line is already in use.');
  if (lot.moduleInstallation) throw new Error('Finish or cancel the module installation first.');
  const layout = lot.moduleLayout || BuildingModule.getInitialLayout(lot.buildingType, { legacyEligible: false });
  if (!BuildingModule.getCapabilities({ buildingType: lot.buildingType, layout }).extractorSlots.includes(slot)) {
    throw new Error('Choose an available extraction line.');
  }
  const baseline = !!vars.baselineResource || key === 'BaselineExtractResourceStart';
  const resource = baseline ? (vars.baselineResource || vars.resource) : lot.depositResource;
  const quantity = Number(vars.yield);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Choose a positive extraction amount.');
  if (!baseline && (!lot.prospectingClaim || lot.depositId !== vars.deposit?.id || quantity > lot.depositYieldRemaining)) {
    throw new Error('The claim cannot supply this amount.');
  }
  changeTrainingInventory(next, vars.destination, vars.destination_slot, [], 1);
  const lotId = Number(Object.keys(next.lots).find(id => next.lots[id] === lot));
  const asteroid = options.asteroid;
  const ppm = Math.round(Asteroid.Entity.getAbundanceAtLot(asteroid, Lot.toIndex(lotId), resource) * 1e6);
  const claim = !baseline && Claim.fromEntity({ Claim: lot.prospectingClaim,
    Location: { location: { label: Entity.IDS.LOT, id: lotId }, locations: [{ label: Entity.IDS.LOT, id: lotId }] },
    Deposit: { status: Deposit.STATUSES.SAMPLED, resource, initialYield: lot.depositYield, remainingYield: lot.depositYieldRemaining } }, { localAbundancePpm: ppm });
  const quote = Mining.quote({ mode: baseline ? 'baseline' : 'claim', lotId, resource, quantity,
    ...(baseline ? { globalAbundancePpm: Mining.getGlobalAbundancePpm(asteroid.Celestial.abundances, resource), localAbundancePpm: ppm } : { claim }),
    bonusFixed64: getModuleEffectiveBonus(options.extractionBonus || 1, { enabled: true, layout }),
    timeAcceleration: options.timeAcceleration || 24 });
  const timing = options.getTiming ? options.getTiming({ facility: vars.extractor, destination: vars.destination, destinationSlot: vars.destination_slot, outputs: [{ product: resource, amount: quantity }], duration: Number(quote.realSeconds) }) : { finishTime: now + Number(quote.realSeconds) };
  const { finishTime } = timing;
  applyTrainingTiming(next, timing);
  if (!baseline) lot.depositYieldRemaining -= quantity;
  lot.extractionJobs[slot] = { slot, status: Extractor.STATUSES.RUNNING, outputProduct: resource,
    yield: quantity, destination: vars.destination, destinationSlot: vars.destination_slot, finishTime };
  next.actionItems ||= [];
  next.actionItems.push({ id: actionId, hash: actionId, hiddenBy: [], unresolvedFor: [vars.caller_crew],
    entities: [vars.extractor, vars.destination], data: {},
    event: { name: 'ResourceExtractionStarted', event: 'ResourceExtractionStarted', timestamp: now,
      returnValues: { extractor: vars.extractor, extractorSlot: slot, callerCrew: vars.caller_crew,
        deposit: vars.deposit, destination: vars.destination, destinationSlot: vars.destination_slot,
        resource, yield: quantity, mode: baseline ? 0 : 1, finishTime } } });
  next.taskReadyAt = Math.max(next.taskReadyAt || 0, finishTime);
  return next;
}
