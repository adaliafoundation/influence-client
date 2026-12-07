const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { render, screen, fireEvent, waitFor } = require('@testing-library/react');
const { Building, BuildingModule, Entity, Lot } = require('@influenceth/sdk');
const ModuleInstallationDialog = require('./ModuleInstallationDialog').default;
const Context = require('~/contexts/ChainTransactionContext').default;
const layout = BuildingModule.getInitialLayout(Building.IDS.WAREHOUSE, { legacyEligible: true });
const building = { label: Entity.IDS.BUILDING, id: 20, Location: { locations: [{ label: Entity.IDS.LOT, id: Lot.toId(1, 10) }] } };
const mockCrew = { id: 7, _timeAcceleration: 24, _location: { lotId: Lot.toId(1, 10) }, Crew: { readyAt: 0 } };
const mockSource = { inventory: { label: Entity.IDS.BUILDING, id: 21 }, slot: 2,
  items: Object.entries(BuildingModule.getType('WAREHOUSE_CAPACITY').inputs).map(([product, amount]) => ({ product: Number(product), amount })) };
const mockDispatch = jest.fn();
const mockSupply = { ready: true, sources: [mockSource], entities: [], activeEntities: [{ id: 21, label: Entity.IDS.BUILDING }] };
jest.mock('~/hooks/useCrewContext', () => () => ({ crew: mockCrew, authorize: () => ({ status: 'allowed' }), recheckAuthorization: async () => ({ status: 'allowed' }) }), { virtual: true });
jest.mock('~/hooks/useBlockTime', () => () => 100, { virtual: true });
jest.mock('~/hooks/useSourceArrivals', () => () => ({ duration: 30, error: null }), { virtual: true });
jest.mock('~/hooks/useAsteroid', () => () => ({ data: { id: 1 } }), { virtual: true });
jest.mock('~/hooks/useEntity', () => selection => ({ data: selection && mockSupply.activeEntities[0] }), { virtual: true });
jest.mock('~/hooks/useLot', () => id => ({ data: { id } }), { virtual: true });
jest.mock('~/hooks/useStore', () => select => select({ dispatchActionDialog: mockDispatch }), { virtual: true });
jest.mock('~/contexts/ChainTransactionContext', () => ({ __esModule: true, default: require('react').createContext(null) }), { virtual: true });
jest.mock('~/contexts/ActionSubmissionContext', () => ({ useActionSubmission: () => ({ busy: false, requestClose: jest.fn() }) }), { virtual: true });
jest.mock('~/components/ActionSubmissionProvider', () => ({ children }) => children, { virtual: true });
jest.mock('~/components/ButtonAlt', () => ({ children, ...props }) => <button {...props}>{children}</button>, { virtual: true });
jest.mock('~/components/Icons', () => new Proxy({}, { get: () => () => null }), { virtual: true });
jest.mock('~/components/WarningAlert', () => ({ children }) => <div>{children}</div>, { virtual: true });
jest.mock('~/components/BuildingModuleCard', () => () => <div>Capacity module</div>, { virtual: true });
jest.mock('~/components/MaterialSources', () => ({
  __esModule: true, default: ({ children, addButtonLabel }) => <div><button>{addButtonLabel}</button>{children}</div>,
  useMaterialSources: () => mockSupply
}), { virtual: true });
jest.mock('~/lib/moduleRemoval', () => ({ getModuleInstallationRestriction: () => null }), { virtual: true });
jest.mock('~/lib/processSources', () => jest.requireActual('../../../../../lib/processSources'), { virtual: true });
jest.mock('~/lib/utils', () => ({ formatTimer: String, getCrewAbilityBonuses: () => ({ totalBonus: 1 }),
  locationsArrToObj: () => ({ lotId: 10 }) }), { virtual: true });
jest.mock('~/lib/actionStages', () => ({ NOT_STARTED: 0, STARTING: 1 }), { virtual: true });
jest.mock('../../ActionDialog', () => ({ ActionDialogShell: ({ children }) => children, ActionDialogInner: ({ children }) => children }));
jest.mock('../../actionDialogs/components', () => ({
  ActionDialogBody: ({ children }) => children, ActionDialogHeader: ({ action }) => <h1>{action.label}</h1>,
  ActionDialogFooter: ({ onGo, goLabel, disabled }) => <button disabled={disabled} onClick={onGo}>{goLabel}</button>,
  InventorySelectionDialog: ({ open, onSelected }) => open ? <button onClick={() => onSelected({ id: 21, label: 5, slot: 2 })}>Select market destination</button> : null,
  ActionDialogStats: () => null, FlexSection: ({ children }) => children, FlexSectionBlock: ({ children }) => children,
  FlexSectionSpacer: () => null, MultiSourceWrapper: ({ children }) => children,
  BuildingRequirementsSection: ({ label }) => <h2>{label}</h2>,
  formatTimeRequirements: details => ({ total: details.reduce((sum, [time]) => sum + time, 0), details })
}));
const show = execute => render(<Context.Provider value={{ execute, getStatus: () => 'ready' }}>
  <ModuleInstallationDialog building={building} state={{ layout }} slot={2} moduleType="WAREHOUSE_CAPACITY" asteroidId={1} onClose={jest.fn()} />
</Context.Provider>);
test('uses construction requirements and source controls, and submits the allocated materials', async () => {
  const execute = jest.fn(); show(execute);
  expect(screen.getByRole('heading', { name: 'Install Module' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Construction Materials' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Source from Inventory' })).toBeVisible();
  expect(screen.queryByText(/Site Timer/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Install' }));
  await waitFor(() => expect(execute).toHaveBeenCalledWith('ModuleInstallStart', expect.objectContaining({ slot: 2, sources: [mockSource] })));
});
test('chooses storage and opens the market with the module recipe selected', async () => {
  show(jest.fn());
  fireEvent.click(screen.getByRole('button', { name: 'Source from Market' }));
  fireEvent.click(screen.getByRole('button', { name: 'Select market destination' }));
  await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith('SHOPPING_LIST', { destination: mockSupply.activeEntities[0], destinationSlot: 2,
    preselect: { processId: BuildingModule.getType('WAREHOUSE_CAPACITY').processType } }));
});
