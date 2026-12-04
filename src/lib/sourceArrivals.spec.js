const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Entity, Inventory, Product } = require('@influenceth/sdk');
const { getSourceArrivals } = require('./sourceArrivals');
const product = Product.IDS.CEMENT;
const entities = [1, 2].map(id => ({ id, label: Entity.IDS.BUILDING,
  Inventories: [{ slot: 2, inventoryType: Inventory.IDS.WAREHOUSE_PRIMARY,
    mass: Product.TYPES[product].massPerUnit, volume: Product.TYPES[product].volumePerUnit }],
  InventoryLogistics: [{ slot: 2, handlingReadyAt: id === 1 ? 200 : 100 }] }));
const sources = entities.map(entity => ({ inventory: { id: entity.id, label: entity.label }, slot: 2, items: [{ product, amount: 1 }] }));
const args = { sources, entities, now: 100, inventoryV2: true, bonuses: { mass: 1, volume: 1 },
  getTrip: entity => ({ travel: entity.id === 1 ? 10 : 80, distance: entity.id === 1 ? 1 : 8 }) };

test('parallel arrivals use each source handling plus travel, not their sum or independent maxima', () => {
  const result = getSourceArrivals(args);
  expect(result.arrivals.map(item => item.arrival)).toEqual([110, 80]);
  expect(result.duration).toBe(110);
});

test('a single source uses the same calculation and legacy handling remains disabled', () => {
  expect(getSourceArrivals({ ...args, sources: sources.slice(0, 1) }).duration).toBe(110);
  expect(getSourceArrivals({ ...args, inventoryV2: false }).duration).toBe(80);
});

test('unknown inventories fail explicitly rather than advertising instant arrival', () => {
  expect(() => getSourceArrivals({ ...args, entities: [] })).toThrow('Waiting for source inventory');
});

test('receiving back into a source quotes capacity after its withdrawal', () => {
  const unit = Product.TYPES[product];
  const destination = { id: 3, label: Entity.IDS.BUILDING, Inventories: [{ slot: 2,
    inventoryType: Inventory.IDS.WAREHOUSE_PRIMARY, mass: 10 * unit.massPerUnit, volume: 10 * unit.volumePerUnit,
    _moduleCapacity: { massConstraint: 10 * unit.massPerUnit, volumeConstraint: 10 * unit.volumePerUnit } }] };
  const output = { ...args, entities: [destination], destination, destinationSlot: 2,
    sources: [{ inventory: { id: 3, label: Entity.IDS.BUILDING }, slot: 2, items: [{ product, amount: 5 }] }],
    outputs: [{ product, amount: 5 }] };
  expect(getSourceArrivals(output).outputHandling).toBe(0);
  expect(getSourceArrivals({ ...output, sources: [] }).outputHandling).toBeGreaterThan(0);
});
