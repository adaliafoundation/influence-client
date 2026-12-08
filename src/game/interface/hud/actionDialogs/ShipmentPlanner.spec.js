import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from 'styled-components';
import { Inventory, Lot } from '@influenceth/sdk';
import { ShipmentPlanner } from './ShipmentPlanner';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';

let mockPermission = 'allowed';
const mockCrew = { id: 7, label: 1, _timeAcceleration: 1, _inventoryBonuses: { mass: 1, volume: 1 } };
const mockAuthorize = jest.fn(() => ({ status: mockPermission }));
const mockRecheck = jest.fn(async () => ({ status: 'allowed' }));
const mockExecute = jest.fn();
const mockNavigate = jest.fn();
const mockReport = jest.fn();
const mockEntities = [1, 2, 3].map(id => ({ id, label: 5, Location: { locations: [{ label: 4, id: Lot.toId(1, id) }, { label: 3, id: 1 }] },
  Inventories: [{ slot: 2, inventoryType: Inventory.IDS.WAREHOUSE_PRIMARY, status: Inventory.STATUSES.AVAILABLE, mass: 0, volume: 0, contents: [{ product: 1, amount: 100 }] }] }));
const mockChosen = mockEntities.slice(0, 2).map(entity => ({ id: entity.id, label: 5, slot: 2, items: [{ product: 1, amount: 5 }] }));
jest.mock('~/hooks/useCrewContext', () => () => ({ crew: mockCrew, authorize: mockAuthorize, recheckAuthorization: mockRecheck }), { virtual: true });
jest.mock('~/contexts/ChainTransactionContext', () => ({ __esModule: true, default: require('react').createContext(null) }), { virtual: true });
jest.mock('~/contexts/ActionSubmissionContext', () => ({ useActionSubmission: () => ({ busy: false, navigate: mockNavigate }) }), { virtual: true });
jest.mock('~/hooks/useEntity', () => ref => ({ data: mockEntities.find(entity => entity.id === ref?.id) }), { virtual: true });
jest.mock('~/hooks/useBuildingModules', () => () => ({ modulesEnabled: false }), { virtual: true });
jest.mock('~/hooks/useBuildingConstruction', () => () => ({}), { virtual: true });
jest.mock('~/hooks/useInventoryV2', () => () => false, { virtual: true });
jest.mock('~/hooks/useBlockTime', () => () => 100, { virtual: true });
jest.mock('~/hooks/useFailureReporter', () => () => mockReport, { virtual: true });
jest.mock('~/hooks/actionManagers/useDeliveryManager', () => () => ({ currentDeliveryActions: [] }), { virtual: true });
jest.mock('~/hooks/useMaterialSources', () => (_requirements, selections) => ({
  sources: selections.filter(ref => ref.items.length).map(({ id, label, slot, items }) => ({ inventory: { id, label }, slot, items })),
  entities: mockEntities, activeEntities: mockEntities.slice(0, 2), missing: [], loading: false
}), { virtual: true });
jest.mock('~/lib/buildingCapabilities', () => ({ withBuildingCapabilities: entity => entity }), { virtual: true });
jest.mock('~/lib/inventorySelection', () => jest.requireActual('../../../../lib/inventorySelection'), { virtual: true });
jest.mock('~/lib/shipmentPlan', () => jest.requireActual('../../../../lib/shipmentPlan'), { virtual: true });
jest.mock('~/lib/utils', () => ({
  getCrewAbilityBonuses: () => ({ totalBonus: 1 }),
  locationsArrToObj: () => ({ asteroidId: 1, lotIndex: 1, lotId: 123 }), formatTimer: String, reactBool: Boolean
}), { virtual: true });
jest.mock('~/lib/actionStages', () => ({ NOT_STARTED: 'NOT_STARTED' }), { virtual: true });
jest.mock('../ActionDialog', () => ({ ActionDialogInner: ({ children }) => children, useAsteroidAndLot: () => ({}) }));
jest.mock('~/components/ButtonAlt', () => ({ children, disabled, onClick, className }) => <button className={className} disabled={disabled} onClick={onClick}>{children}</button>, { virtual: true });
jest.mock('~/components/IconButton', () => ({ children, borderless, marginless, ...props }) => <button {...props}>{children}</button>, { virtual: true });
jest.mock('~/components/AssetBlock', () => ({ children }) => <div>{children}</div>, { virtual: true });
jest.mock('~/components/EntityName', () => ({ id }) => <span>Inventory {id}</span>, { virtual: true });
jest.mock('~/components/ResourceThumbnail', () => () => null, { virtual: true });
jest.mock('~/components/HorizontalGallery', () => ({ children }) => <div>{children}</div>, { virtual: true });
jest.mock('~/components/Icons', () => ({ CloseIcon: () => null, ForwardIcon: () => null, SurfaceTransferIcon: () => null, TransferToSiteIcon: () => null }), { virtual: true });
jest.mock('./components', () => ({
  ActionDialogHeader: () => null,
  ActionDialogBody: ({ children }) => <main>{children}</main>,
  ActionDialogFooter: ({ onGo, disabled, goLabel }) => <button disabled={disabled} onClick={onGo}>{goLabel}</button>,
  FlexSection: ({ children }) => <div>{children}</div>, Section: ({ children }) => <section>{children}</section>,
  InventoryInputBlock: () => null, SectionTitle: ({ children }) => <h3>{children}</h3>,
  ResourceGridSection: ({ label }) => <h4>{label}</h4>, WarningAlert: ({ children }) => <div>{children}</div>,
  SwayInputBlockInner: () => null,
  InventorySelectionDialog: props => props.open && props.isSourcing ? <button onClick={() => { props.onSelected(mockChosen); props.onClose(); }}>Apply sources</button> : null,
  getBuildingRequirements: () => [{ i: 1, inNeed: 100, totalRequired: 100 }],
  formatMass: String, formatVolume: String, formatResourceAmount: String, formatSurfaceDistance: String, formatTimeRequirements: value => value
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission = 'allowed';
  mockAuthorize.mockImplementation(() => ({ status: mockPermission }));
  mockRecheck.mockResolvedValue({ status: 'allowed' });
});
const setup = async props => {
  render(<ThemeProvider theme={{ colors: { main: '#00aacc' } }}><ChainTransactionContext.Provider value={{ execute: mockExecute }}>
    <ShipmentPlanner asteroid={{ id: 1 }} initialDestination={mockEntities[2]} destinationSlot={2} {...props} />
  </ChainTransactionContext.Provider></ThemeProvider>);
  fireEvent.click(await screen.findByText('Choose inventories & items'));
  fireEvent.click(screen.getByText('Apply sources'));
};
test('submits one batch with a shared destination and preserves individual cargo', async () => {
  await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Send 2 Shipments' }));
  await waitFor(() => expect(mockExecute).toHaveBeenCalled());
  expect(mockExecute.mock.calls[0][0]).toBe('SendDelivery');
  const calls = mockExecute.mock.calls[0][1];
  expect(calls.map(call => call.origin.id)).toEqual([1, 2]);
  expect(calls.every(call => call.dest.id === 3 && call.products[0].amount === 5)).toBe(true);
});
test('construction supplies return to construction only through submission navigation', async () => {
  await setup({ constructionLot: { id: 123, building: mockEntities[2] } });
  fireEvent.click(screen.getByRole('button', { name: 'Send 2 Shipments' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('CONSTRUCT', { lotId: 123 }));
  expect(mockExecute).toHaveBeenCalled();
});
test('proposals recheck origin control and report changed permissions before execution', async () => {
  mockAuthorize.mockImplementation((_intent, [, target]) => ({ status: target?.id === 3 ? 'denied' : 'allowed' }));
  mockRecheck.mockResolvedValue({ status: 'denied' });
  await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Propose 2 Shipments' }));
  await waitFor(() => expect(mockReport).toHaveBeenCalledWith({ status: 'denied' }));
  expect(mockExecute).not.toHaveBeenCalled();
  mockAuthorize.mockImplementation(() => ({ status: 'allowed' }));
});

test('proposals preserve separate prices and use the same common destination', async () => {
  mockAuthorize.mockImplementation((_intent, [, target]) => ({ status: target?.id === 3 ? 'denied' : 'allowed' }));
  await setup();
  fireEvent.click(screen.getByRole('button', { name: 'Propose 2 Shipments' }));
  await waitFor(() => expect(mockExecute).toHaveBeenCalled());
  expect(mockRecheck).toHaveBeenCalledTimes(2);
  expect(mockExecute.mock.calls[0][0]).toBe('PackageDelivery');
  expect(mockExecute.mock.calls[0][1].map(call => [call.dest.id, call.price])).toEqual([[3, 0], [3, 0]]);
});

test('unresolved access cannot become a recipient proposal', async () => {
  mockAuthorize.mockImplementation((_intent, [, target]) => ({ status: target?.id === 3 ? 'unresolved' : 'allowed' }));
  await setup();
  expect(screen.getByRole('button', { name: 'Send 2 Shipments' })).toBeDisabled();
  expect(mockExecute).not.toHaveBeenCalled();
});
