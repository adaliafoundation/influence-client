import useMaterialSources from './useMaterialSources';

let mockQueries;
jest.mock('@tanstack/react-query', () => ({ useQueries: () => mockQueries }));
jest.mock('./useBuildingModules', () => ({ useBuildingModuleStates: entities => entities.map(() => ({})) }));
jest.mock('./useEntity', () => ({ entityQueryOptions: selection => selection }));
jest.mock('~/lib/buildingCapabilities', () => ({ withBuildingCapabilities: entity => entity }), { virtual: true });
jest.mock('~/lib/processSources', () => jest.requireActual('../lib/processSources'), { virtual: true });

jest.mock('~/lib/inventorySelection', () => jest.requireActual('../lib/inventorySelection'), { virtual: true });

const requirements = [{ product: 1, amount: 10 }];
const selections = [1, 2].map(id => ({ id, label: 5, slot: 2 }));
beforeEach(() => {
  mockQueries = [4, 20].map((amount, index) => ({ data: {
    id: index + 1, label: 5, Inventories: [{ slot: 2, contents: [{ product: 1, amount }] }]
  } }));
});
test('the picker and transaction share capped allocations in selection order', () => {
  const supply = useMaterialSources(requirements, selections);
  expect(supply.sources.map(source => source.items[0].amount)).toEqual([4, 6]);
  expect(supply.missing).toEqual([]);
  expect(supply.ready).toBe(true);
});
test('loading and failed inventories cannot be applied as checked supplies', () => {
  mockQueries[1] = { isPending: true };
  expect(useMaterialSources(requirements, selections)).toMatchObject({ loading: true, ready: false,
    missing: [{ product: 1, amount: 6 }] });
  mockQueries[1] = { error: new Error('Unavailable') };
  expect(useMaterialSources(requirements, selections)).toMatchObject({ ready: false, error: mockQueries[1].error });
});

test('custom cargo hydrates explicit quantities rather than allocating all inventory stock', () => {
  const refs = selections.map((ref, index) => ({ ...ref, items: [{ product: 1, amount: index + 1 }] }));
  expect(useMaterialSources(undefined, refs)).toMatchObject({ ready: true, sources: [
    { items: [{ product: 1, amount: 1 }] }, { items: [{ product: 1, amount: 2 }] }
  ] });
});
