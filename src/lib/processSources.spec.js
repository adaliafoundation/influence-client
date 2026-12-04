import { recipeInputs, processSources, allocateSupplies } from './processSources';

test('rounds inputs using the same Q32 recipe amount as the transaction', () => {
  expect(recipeInputs({ 1: 3 }, 0.5)).toEqual([{ product: 1, amount: 2 }]);
  expect(() => recipeInputs({ 1: 3 }, 0)).toThrow();
});
test('single-source production uses the same allocation format', () => {
  const origin = { label: 5, id: 1 };
  const requirements = recipeInputs({ 1: 10 });
  expect(processSources({ origin, originSlot: 2, requirements })).toEqual([
    { inventory: origin, slot: 2, items: requirements }
  ]);
});
test('split supplies must match the recipe exactly and cannot repeat a source', () => {
  const requirements = recipeInputs({ 1: 10 });
  const sources = [1, 2].map(id => ({ inventory: { label: 5, id }, slot: 2, items: [{ product: 1, amount: 5 }] }));
  expect(processSources({ sources, requirements })).toBe(sources);
  expect(() => processSources({ sources: [sources[0]], requirements })).toThrow();
  expect(() => processSources({ sources: [sources[0], sources[0]], requirements })).toThrow();
});

test('allocates split recipes without spending unrelated goods or surplus', () => {
  const requirements = [{ product: 1, amount: 10 }, { product: 2, amount: 3 }];
  const inventories = [
    { inventory: { label: 5, id: 1 }, slot: 2, contents: [{ product: 1, amount: 4 }] },
    { inventory: { label: 5, id: 2 }, slot: 2, contents: [{ product: 1, amount: 20 }, { product: 2, amount: 3 }, { product: 3, amount: 100 }] }
  ];
  expect(allocateSupplies(requirements, inventories)).toEqual({ sources: [
    { inventory: inventories[0].inventory, slot: 2, items: [{ product: 1, amount: 4 }] },
    { inventory: inventories[1].inventory, slot: 2, items: [{ product: 1, amount: 6 }, { product: 2, amount: 3 }] }
  ], missing: [] });
  expect(allocateSupplies(requirements, inventories.slice(0, 1)).missing).toEqual([
    { product: 1, amount: 6 }, { product: 2, amount: 3 }
  ]);
  expect(() => allocateSupplies(requirements, [inventories[0], inventories[0]])).toThrow('already selected');
});
