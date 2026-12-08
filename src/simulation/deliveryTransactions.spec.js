import { Delivery, Entity, Product } from '@influenceth/sdk';
import { applyDeliveryTransaction } from './deliveryTransactions';
import { inventoryLessonLots } from './moduleLessonFixture';

jest.mock('~/lib/priceUtils', () => ({ TOKEN: { SWAY: 'SWAY' }, TOKEN_SCALE: { SWAY: 1 } }), { virtual: true });

const fixture = () => {
  const simulation = { lots: inventoryLessonLots() };
  const [origin, destination] = Object.values(simulation.lots).map(lot => ({ id: lot.buildingId, label: Entity.IDS.BUILDING }));
  return { simulation, vars: { origin, origin_slot: 2, dest: destination, dest_slot: 2,
    products: [{ product: Product.IDS.CEMENT, amount: 1000 }], caller_crew: { id: 1, label: Entity.IDS.CREW } } };
};
const options = { getTiming: () => ({ finishTime: 200, crewReadyAt: 100, handling: [] }) };

test('sending from crowded storage debits immediately and credits only after arrival', () => {
  const { simulation, vars } = fixture();
  const original = Object.values(simulation.lots)[0].inventoryContents[2][Product.IDS.CEMENT];
  const sent = applyDeliveryTransaction(simulation, 'SendDelivery', vars, 100, options);
  expect(Object.values(sent.lots)[0].inventoryContents[2][Product.IDS.CEMENT]).toBe(original - 1000);
  expect(Object.values(sent.lots)[1].inventoryContents[2]).toEqual({});
  expect(Object.values(simulation.lots)[0].inventoryContents[2][Product.IDS.CEMENT]).toBe(original);
  const receive = { delivery: { id: 1 } };
  expect(() => applyDeliveryTransaction(sent, 'ReceiveDelivery', receive, 199)).toThrow('in transit');
  const received = applyDeliveryTransaction(sent, 'ReceiveDelivery', receive, 200);
  expect(Object.values(received.lots)[1].inventoryContents[2][Product.IDS.CEMENT]).toBe(1000);
  expect(received.moduleDeliveries[0].Delivery.status).toBe(Delivery.STATUSES.COMPLETE);
  expect(received.actionItems).toEqual([]);
  expect(() => applyDeliveryTransaction(received, 'ReceiveDelivery', receive, 201)).toThrow('already settled');
});

test('insufficient supplies leave the original inventories and shipment list unchanged', () => {
  const { simulation, vars } = fixture();
  vars.products[0].amount = Number.MAX_SAFE_INTEGER;
  const before = JSON.stringify(simulation);
  expect(() => applyDeliveryTransaction(simulation, 'SendDelivery', vars, 100, options)).toThrow('Not enough materials');
  expect(JSON.stringify(simulation)).toBe(before);
});

test('batch shipments create individual deliveries and later timing sees earlier reservations', () => {
  const { simulation, vars } = fixture();
  const getTiming = jest.fn((_job, snapshot) => ({ finishTime: 200 + (snapshot.moduleDeliveries?.length || 0), crewReadyAt: 100, handling: [] }));
  const sent = applyDeliveryTransaction(simulation, 'SendDelivery', [vars, vars], 100, { getTiming });
  expect(sent.moduleDeliveries.map(delivery => delivery.Delivery.finishTime)).toEqual([200, 201]);
  expect(sent.actionItems).toHaveLength(2);
  expect(simulation.moduleDeliveries).toBeUndefined();
  const original = JSON.stringify(simulation);
  expect(() => applyDeliveryTransaction(simulation, 'SendDelivery', [vars, { ...vars, products: [{ product: Product.IDS.CEMENT, amount: Number.MAX_SAFE_INTEGER }] }], 100, options)).toThrow();
  expect(JSON.stringify(simulation)).toBe(original);
});
