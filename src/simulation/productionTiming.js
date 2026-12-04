import { Asteroid, BuildingModule, Entity, Lot, Time } from '@influenceth/sdk';
import { getSourceArrivals } from '../lib/sourceArrivals';
import { withBuildingCapabilities } from '../lib/buildingCapabilities';
import { getMockBuildingInventories, getMockShipInventories } from './inventories';
import { trainingInventoryReservations } from './inventoryReservations';
import { findTrainingLot } from './inventoryLedger';

export function trainingEntity(simulation, entity) {
  const lot = findTrainingLot(simulation, entity);
  if (!lot) throw new Error('Choose a training entity.');
  const lotId = Number(Object.keys(simulation.lots).find(id => simulation.lots[id] === lot));
  const building = entity.label === Entity.IDS.BUILDING;
  const projected = { ...entity, Name: { name: lot.entityName },
    ...(building ? { Building: { buildingType: lot.buildingType, status: lot.buildingStatus } } : { Ship: { shipType: lot.shipType } }),
    Location: { locations: [{ label: Entity.IDS.LOT, id: lotId }, { label: Entity.IDS.ASTEROID, id: Lot.toPosition(lotId).asteroidId }] },
    Processors: Object.values(lot.processJobs || {}), Extractors: Object.values(lot.extractionJobs || {}),
    DryDocks: Object.values(lot.assemblyJobs || {}),
    Inventories: building ? getMockBuildingInventories(lot.buildingType, lot.buildingStatus, lot.inventoryContents, lot.moduleLayout)
      : getMockShipInventories(lot.shipType, lot.inventoryContents),
    ...trainingInventoryReservations(simulation, entity) };
  projected.Inventories.forEach(inventory => {
    let logistics = projected.InventoryLogistics.find(item => item.slot === inventory.slot);
    if (!logistics) { logistics = { slot: inventory.slot }; projected.InventoryLogistics.push(logistics); }
    logistics.handlingReadyAt = lot.handlingReadyAt?.[inventory.slot] || 0;
  });
  return building ? withBuildingCapabilities(projected, { enabled: true,
    layout: lot.moduleLayout || BuildingModule.getInitialLayout(lot.buildingType, { legacyEligible: false }) }) : projected;
}

export function getTrainingProductionTiming(simulation, { crew, now, travelBonus, distanceBonus }, {
  facility, sources = [], destination, destinationSlot, outputs = [], duration, recovery, arrivalTime, transfer
}) {
  const host = trainingEntity(simulation, facility);
  const hostLot = host.Location.locations[0].id;
  const asteroidId = Lot.toPosition(hostLot).asteroidId;
  const trip = entity => {
    const lotId = entity.Location.locations.find(location => location.label === Entity.IDS.LOT).id;
    return { distance: Asteroid.getLotDistance(asteroidId, Lot.toIndex(hostLot), Lot.toIndex(lotId)),
      travel: Asteroid.getLotTravelTimeReal(asteroidId, Lot.toIndex(hostLot), Lot.toIndex(lotId),
        travelBonus, distanceBonus, crew._timeAcceleration) };
  };
  const receiver = destination && trainingEntity(simulation, destination);
  const supplies = getSourceArrivals({ sources, entities: sources.map(source => trainingEntity(simulation, source.inventory)),
    destination: receiver, destinationSlot, outputs, bonuses: crew._inventoryBonuses, now, inventoryV2: true, getTrip: trip });
  if (transfer) return { finishTime: now + supplies.duration + trip(receiver).travel + supplies.outputHandling,
    crewReadyAt: crew.Crew.readyAt, handling: [
      ...sources.map((source, index) => ({ entity: source.inventory, slot: source.slot, readyAt: now + supplies.arrivals[index].handling })),
      { entity: destination, slot: destinationSlot, readyAt: now + supplies.outputHandling }
    ] };
  const crewTravel = trip(crew).travel;
  if (recovery) {
    const cancellation = recovery === 'cancel';
    const start = Math.max(now, crew.Crew.readyAt || 0);
    const departure = cancellation ? Math.max(now, arrivalTime) : start + crewTravel;
    return { finishTime: departure + (receiver ? trip(receiver).travel : 0) + supplies.outputHandling,
      crewReadyAt: cancellation ? crew.Crew.readyAt : start + crewTravel * 2 + supplies.outputHandling,
      handling: destination ? [{ entity: destination, slot: destinationSlot, readyAt: now + supplies.outputHandling }] : [] };
  }
  const readyDelay = Math.max(crewTravel, supplies.duration);
  const start = Math.max(now, crew.Crew.readyAt || 0);
  const handling = sources.map((source, index) => ({ entity: source.inventory, slot: source.slot,
    readyAt: now + supplies.arrivals[index].handling }));
  if (destination) handling.push({ entity: destination, slot: destinationSlot, readyAt: now + supplies.outputHandling });
  return { finishTime: start + readyDelay + duration + (receiver ? trip(receiver).travel : 0) + supplies.outputHandling,
    arrivalTime: start + supplies.duration, crewReadyAt: start + readyDelay + Time.getCrewLaborDuration(duration) + crewTravel, handling };
}

export function applyTrainingTiming(simulation, timing) {
  simulation.taskReadyAt = Math.max(simulation.taskReadyAt || 0, timing.finishTime);
  simulation.crewReadyAt = Math.max(simulation.crewReadyAt || 0, timing.crewReadyAt || 0);
  (timing.handling || []).forEach(({ entity, slot, readyAt }) => {
    const lot = findTrainingLot(simulation, entity);
    lot.handlingReadyAt ||= {};
    lot.handlingReadyAt[slot] = Math.max(lot.handlingReadyAt[slot] || 0, readyAt);
  });
}
