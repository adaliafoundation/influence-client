import { Building, BuildingModule, Delivery } from '@influenceth/sdk';
import { applyModuleTransaction } from './moduleTransactions';

const warehouse = { label: 5, id: 10 };
const destination = { label: 5, id: 11 };
const recipe = BuildingModule.TYPES.WAREHOUSE_CAPACITY.inputs;
const items = Object.entries(recipe).map(([product, amount]) => ({ product: Number(product), amount }));
const fixture = () => ({ lots: {
  1: { buildingId: 10, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: { ...recipe } } },
  2: { buildingId: 11, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: {} } }
} });
const start = { building: warehouse, slot: 1, module_type: BuildingModule.IDS.WAREHOUSE_CAPACITY,
  sources: [{ inventory: warehouse, slot: 2, items }] };
const operation = { building: warehouse, operation_id: '1', destination, destination_slot: 2, caller_crew: { label: 1, id: 7 } };

test('installation spends exact inputs and cannot complete early or twice', () => {
  const initial = fixture();
  const started = applyModuleTransaction(initial, 'ModuleInstallStart', start, 100);
  expect(initial.lots[1].inventoryContents[2]).toEqual(recipe);
  expect(Object.values(started.lots[1].inventoryContents[2]).every(amount => amount === 0)).toBe(true);
  expect(() => applyModuleTransaction(started, 'ModuleInstallFinish', operation, 100)).toThrow('in progress');
  const finished = applyModuleTransaction(started, 'ModuleInstallFinish', operation, started.lots[1].moduleInstallation.finishTime);
  expect(finished.lots[1].moduleLayout.modules).toHaveLength(1);
  const slot = BuildingModule.getMaterialsSlot(1);
  expect(finished.lots[1].inventoryContents[slot]).toEqual(recipe);
  expect(() => applyModuleTransaction(finished, 'ModuleInstallStart', { ...start, slot: 2,
    sources: [{ inventory: warehouse, slot, items }] }, 999999)).toThrow('locked');
  expect(() => applyModuleTransaction(finished, 'ModuleInstallFinish', operation, 999999)).toThrow('no longer current');
});

test('a late-source failure leaves the caller state untouched', () => {
  const initial = fixture();
  const snapshot = JSON.stringify(initial);
  const sources = items.map((item, index) => ({ inventory: index ? destination : warehouse,
    slot: index ? 3 : 2, items: [item] }));
  // Two inventories are enough to expose a debit followed by a failing lookup.
  sources[1].items.push(...sources.slice(2).flatMap(source => source.items));
  expect(() => applyModuleTransaction(initial, 'ModuleInstallStart', { ...start, sources: sources.slice(0, 2) }, 100)).toThrow();
  expect(JSON.stringify(initial)).toBe(snapshot);
});

test('cancellation waits for all arrivals and recovery settles once', () => {
  const started = applyModuleTransaction(fixture(), 'ModuleInstallStart', start, 100);
  started.lots[1].moduleInstallation.arrivalTime = 500;
  const cancelled = applyModuleTransaction(started, 'ModuleInstallCancel', operation, 200);
  const delivery = cancelled.moduleDeliveries[0];
  expect(delivery.Delivery.finishTime).toBe(560);
  expect(cancelled.lots[1].moduleInstallation).toBeNull();
  expect(cancelled.lots[1].inventoryContents[BuildingModule.getMaterialsSlot(1)]).toBeUndefined();
  expect(cancelled.lots[2].inventoryContents[2]).toEqual({});
  const receive = { delivery: { label: 9, id: delivery.id } };
  expect(() => applyModuleTransaction(cancelled, 'ReceiveDelivery', receive, 559)).toThrow('in transit');
  const received = applyModuleTransaction(cancelled, 'ReceiveDelivery', receive, 560);
  expect(received.moduleDeliveries[0].Delivery.status).toBe(Delivery.STATUSES.COMPLETE);
  expect(received.lots[2].inventoryContents[2]).toEqual(BuildingModule.getRecovery({ type: 'WAREHOUSE_CAPACITY', virtual: false, materials: started.lots[1].moduleInstallation.materials }));
  expect(() => applyModuleTransaction(received, 'ReceiveDelivery', receive, 600)).toThrow('already settled');
});

test('removing restoration modules returns no materials', () => {
  const initial = fixture();
  initial.lots[1].moduleLayout = BuildingModule.getInitialLayout(Building.IDS.WAREHOUSE, { legacyEligible: true });
  const removed = applyModuleTransaction(initial, 'ModuleDismantle', { ...operation, slot: 1 }, 100);
  expect(removed.lots[1].moduleLayout.modules).toEqual([]);
  expect(removed.moduleDeliveries).toBeUndefined();
});

test('installation honors transport timing and construction bonuses', () => {
  const getTiming = jest.fn(({ duration }) => ({ finishTime: 500 + duration, arrivalTime: 500, crewReadyAt: 600 }));
  const started = applyModuleTransaction(fixture(), 'ModuleInstallStart', start, 100,
    { getTiming, constructionBonus: 2, timeAcceleration: 24 });
  const quote = BuildingModule.getInstallationQuote({ buildingType: Building.IDS.WAREHOUSE,
    legacyEligible: false, moduleType: 'WAREHOUSE_CAPACITY', slot: 1, bonusFixed64: 2n ** 33n, timeAcceleration: 24 });
  expect(getTiming.mock.calls[0][0].duration).toBe(Number(quote.duration));
  expect(started.lots[1].moduleInstallation.arrivalTime).toBe(500);
  expect(started.taskReadyAt).toBe(500 + Number(quote.duration));
  expect(started.crewReadyAt).toBe(600);
});

test('installation cannot start while a production result is unsettled', () => {
  const initial = fixture();
  initial.lots[1].processJobs = { 1: { finishTime: 50 } };
  expect(() => applyModuleTransaction(initial, 'ModuleInstallStart', start, 100)).toThrow('Finish all building jobs');
});

test('storage removal cannot evade an incoming recovery commitment', () => {
  const initial = fixture();
  initial.lots[1].moduleLayout = BuildingModule.getInitialLayout(Building.IDS.WAREHOUSE, { legacyEligible: true });
  initial.moduleDeliveries = [{ Delivery: { status: Delivery.STATUSES.SENT, dest: warehouse, destSlot: 2,
    contents: [{ product: items[0].product, amount: 1 }] } }];
  expect(() => applyModuleTransaction(initial, 'ModuleDismantle', { ...operation, slot: 1 }, 100)).toThrow('Resolve deliveries');
});
