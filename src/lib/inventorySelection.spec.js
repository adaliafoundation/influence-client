import { setInventoryItems, sumSelectedItems } from './inventorySelection';

test('editing quantities replaces one source, removes empty selections and sums cargo', () => {
  const a = { id: 1, label: 5, slot: 2 }, b = { id: 2, label: 5, slot: 2 };
  const first = setInventoryItems([{ ...b, items: [] }], a, [{ product: 1, amount: 4 }]);
  expect(first).toHaveLength(1);
  const second = setInventoryItems(first, b, [{ product: 1, amount: 6 }, { product: 2, amount: 0 }]);
  expect(sumSelectedItems(second)).toEqual([{ product: 1, amount: 10 }]);
  expect(setInventoryItems(second, a, [{ product: 1, amount: 0 }])).toEqual([second[1]]);
  expect(first[0].items).toEqual([{ product: 1, amount: 4 }]);
});
