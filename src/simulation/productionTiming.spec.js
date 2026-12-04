import { Building, Entity, Product, Time } from '@influenceth/sdk';
import { getTrainingProductionTiming, applyTrainingTiming } from './productionTiming';
import { productionLessonLots } from './moduleLessonFixture';
jest.mock('~/lib/priceUtils', () => ({ TOKEN: { SWAY: 'SWAY' }, TOKEN_SCALE: { SWAY: 1 } }), { virtual: true });

const entity = lot => ({ label: Entity.IDS.BUILDING, id: lot.buildingId });
function fixture() {
  const simulation = { lots: productionLessonLots() };
  const entries = Object.entries(simulation.lots);
  const [hostId, host] = entries.find(([, lot]) => lot.buildingType === Building.IDS.REFINERY);
  const warehouses = entries.filter(([, lot]) => lot.buildingType === Building.IDS.WAREHOUSE);
  const crew = { Crew: { readyAt: 0 }, Location: { locations: [{ label: Entity.IDS.LOT, id: Number(hostId) }] },
    _timeAcceleration: 1, _inventoryBonuses: {} };
  const sources = warehouses.map(([, lot]) => ({ inventory: entity(lot), slot: 2,
    items: [{ product: Product.IDS.METHANE, amount: 800 }] }));
  return { simulation, context: { crew, now: 100, travelBonus: 1, distanceBonus: 1 },
    job: { facility: entity(host), sources, duration: 800 }, warehouses };
}

test('supplies travel concurrently and crew labor uses the shared time rule', () => {
  const { simulation, context, job } = fixture();
  const together = getTrainingProductionTiming(simulation, context, job);
  const separately = job.sources.map(source => getTrainingProductionTiming(simulation, context, { ...job, sources: [source] }));
  expect(together.arrivalTime).toBe(Math.max(...separately.map(timing => timing.arrivalTime)));
  expect(together.arrivalTime).toBeGreaterThan(context.now);
  expect(together.finishTime).toBe(together.arrivalTime + job.duration);
  expect(together.crewReadyAt).toBe(together.arrivalTime + Time.getCrewLaborDuration(job.duration));
});

test('queued inventory handling persists across jobs and output commitments add handling', () => {
  const { simulation, context, job, warehouses } = fixture();
  const [id, warehouse] = warehouses[0];
  warehouse.handlingReadyAt = { 2: context.now + 1000 };
  const timing = getTrainingProductionTiming(simulation, context, { ...job, destination: entity(warehouse),
    destinationSlot: 2, outputs: [{ product: Product.IDS.METHANE, amount: 100000000 }] });
  expect(timing.handling[0].readyAt).toBeGreaterThanOrEqual(context.now + 1000);
  expect(timing.handling[2].readyAt).toBeGreaterThan(timing.handling[0].readyAt);
  applyTrainingTiming(simulation, timing);
  expect(simulation.lots[id].handlingReadyAt[2]).toBe(timing.handling[2].readyAt);
  expect(simulation.taskReadyAt).toBe(timing.finishTime);
  expect(simulation.crewReadyAt).toBe(timing.crewReadyAt);
  applyTrainingTiming(simulation, { finishTime: 100, crewReadyAt: 100 });
  expect(simulation.taskReadyAt).toBe(timing.finishTime);
});

test('cancellation waits for inbound supplies but not for the crew to be free', () => {
  const { simulation, context, job, warehouses } = fixture();
  context.crew.Crew.readyAt = 100000;
  const recovery = { facility: job.facility, destination: entity(warehouses[0][1]), destinationSlot: 2,
    outputs: [{ product: Product.IDS.METHANE, amount: 100 }], recovery: 'cancel', arrivalTime: 500 };
  const waiting = getTrainingProductionTiming(simulation, context, recovery);
  const arrived = getTrainingProductionTiming(simulation, context, { ...recovery, arrivalTime: 50 });
  expect(waiting.finishTime - arrived.finishTime).toBe(400);
  expect(waiting.crewReadyAt).toBe(100000);
  const idleCrew = { ...context, crew: { ...context.crew, Crew: { readyAt: 0 } } };
  expect(getTrainingProductionTiming(simulation, idleCrew, recovery).finishTime).toBe(waiting.finishTime);
});
