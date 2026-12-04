import { Delivery, Entity, Building, Product } from '@influenceth/sdk';
import { applyTrainingTransaction } from './transactions';
jest.mock('~/lib/priceUtils', () => ({ TOKEN: { SWAY: 'SWAY' }, TOKEN_SCALE: { SWAY: 1 } }), { virtual: true });

const destination = { id: 1, label: Entity.IDS.BUILDING };
const product = Product.IDS.METHANE;
const fixture = () => ({ lots: { 1: { buildingId: 1, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: {} } } },
  moduleDeliveries: [1, 2].map(id => ({ id, Delivery: { status: Delivery.STATUSES.SENT, finishTime: 100,
    dest: destination, destSlot: 2, contents: [{ product, amount: 10 }] } })) });
const calls = [1, 2].map(id => ({ key: 'ReceiveDelivery', vars: { delivery: { id, label: Entity.IDS.DELIVERY } } }));

test('finish-all applies every ready delivery exactly once', () => {
  const initial = fixture();
  const result = applyTrainingTransaction(initial, 'FinishAllReady', { finishCalls: calls }, 100);
  expect(result.lots[1].inventoryContents[2][product]).toBe(20);
  expect(initial.lots[1].inventoryContents[2]).toEqual({});
  expect(() => applyTrainingTransaction(result, 'FinishAllReady', { finishCalls: calls }, 100)).toThrow('already settled');
});

test('a failing call leaves the whole training batch unchanged', () => {
  const initial = fixture();
  initial.moduleDeliveries[1].Delivery.finishTime = 200;
  const before = JSON.stringify(initial);
  expect(() => applyTrainingTransaction(initial, 'FinishAllReady', { finishCalls: calls }, 100)).toThrow('in transit');
  expect(JSON.stringify(initial)).toBe(before);
});
