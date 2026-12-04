import { Building, Entity, Process } from '@influenceth/sdk';
import { applyProductionTransaction } from './productionTransactions';

const processor = { label: Entity.IDS.BUILDING, id: 10 };
const warehouse = { label: Entity.IDS.BUILDING, id: 11 };
const other = { label: Entity.IDS.BUILDING, id: 12 };
const process = Process.TYPES[Process.IDS.HUELS_PROCESS];
const product = Number(Object.keys(process.inputs)[0]);
const amount = process.inputs[product];
const fixture = () => ({ lots: {
  1: { buildingId: 10, buildingType: Building.IDS.REFINERY },
  2: { buildingId: 11, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: { [product]: amount / 2 } } },
  3: { buildingId: 12, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: { [product]: amount / 2 } } }
} });
const vars = { processor, processor_slot: 1, process: Process.IDS.HUELS_PROCESS, recipes: 1,
  target_output: Number(Object.keys(process.outputs)[0]), destination: warehouse, destination_slot: 2,
  caller_crew: { label: Entity.IDS.CREW, id: 1 }, sources: [warehouse, other].map(inventory => ({
    inventory, slot: 2, items: [{ product, amount: amount / 2 }]
  })) };

test('multi-source production debits atomically and delivers only once at completion', () => {
  const initial = fixture();
  const started = applyProductionTransaction(initial, 'ProcessProductsStart', vars, 100);
  expect(initial.lots[2].inventoryContents[2][product]).toBe(amount / 2);
  expect(started.lots[2].inventoryContents[2][product]).toBe(0);
  expect(started.lots[3].inventoryContents[2][product]).toBe(0);
  expect(started.lots[2].inventoryContents[2][vars.target_output]).toBeUndefined();
  expect(() => applyProductionTransaction(started, 'ProcessProductsStart', vars, 100)).toThrow('already in use');
  expect(() => applyProductionTransaction(started, 'ProcessProductsFinish', vars, 100)).toThrow('in progress');
  const finished = applyProductionTransaction(started, 'ProcessProductsFinish', vars, started.taskReadyAt);
  expect(finished.lots[2].inventoryContents[2][vars.target_output]).toBe(process.outputs[vars.target_output]);
  expect(finished.actionItems).toEqual([]);
  expect(finished.lots[1].processJobs).toEqual({});
  expect(() => applyProductionTransaction(finished, 'ProcessProductsFinish', vars, started.taskReadyAt)).toThrow('already finished');
});

test('insufficient later source leaves all supplies untouched', () => {
  const initial = fixture();
  initial.lots[3].inventoryContents[2][product] = 0;
  const snapshot = JSON.stringify(initial);
  expect(() => applyProductionTransaction(initial, 'ProcessProductsStart', vars, 100)).toThrow('Not enough');
  expect(JSON.stringify(initial)).toBe(snapshot);
});

test('installation and absent production slots block new jobs', () => {
  const initial = fixture();
  expect(() => applyProductionTransaction(initial, 'ProcessProductsStart', { ...vars, processor_slot: 2 }, 100)).toThrow('available production line');
  initial.lots[1].moduleInstallation = { finishTime: 200 };
  expect(() => applyProductionTransaction(initial, 'ProcessProductsStart', vars, 100)).toThrow('module installation');
});
