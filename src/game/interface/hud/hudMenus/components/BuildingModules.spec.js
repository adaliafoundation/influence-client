import React from 'react';
import { ThemeProvider } from 'styled-components';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Building, BuildingModule } from '@influenceth/sdk';
import BuildingModules from './BuildingModules';
import ChainTransactionContext from '~/contexts/ChainTransactionContext';
import useBuildingModules from '~/hooks/useBuildingModules';
import useCrewContext from '~/hooks/useCrewContext';

jest.mock('~/hooks/useBuildingModules', () => jest.fn(), { virtual: true });
jest.mock('~/hooks/useCrewContext', () => jest.fn(), { virtual: true });
jest.mock('~/hooks/useBlockTime', () => () => 100, { virtual: true });
jest.mock('~/contexts/ChainTransactionContext', () => require('react').createContext({}), { virtual: true });
jest.mock('~/components/ButtonAlt', () => ({ children, ...props }) => <button {...props}>{children}</button>, { virtual: true });
jest.mock('~/components/BuildingModuleCard', () => ({ type, status, children }) => <article>{type}<span>{status}</span>{children}</article>, { virtual: true });
jest.mock('~/components/WarningAlert', () => ({ children }) => <div>{children}</div>, { virtual: true });
jest.mock('~/lib/utils', () => ({ locationsArrToObj: () => ({ asteroidId: 1 }) }), { virtual: true });
jest.mock('./components', () => ({ HudMenuCollapsibleSection: ({ children }) => <section>{children}</section> }));
jest.mock('./ModuleInstallationDialog', () => () => <div>Installation dialog</div>);
jest.mock('./ModuleRecoveryDialog', () => ({ module, installation }) => <div>{module?.virtual ? 'No recovery' : installation ? 'Cancel recovery' : 'Paid recovery'}</div>);
jest.mock('~/components/BuildingModuleArtwork', () => () => null, { virtual: true });
jest.mock('~/components/BuildingModuleMetrics', () => () => null, { virtual: true });
jest.mock('~/lib/buildingModulePresentation', () => require('../../../../../lib/buildingModulePresentation'), { virtual: true });
jest.mock('./BuildingModuleManagement', () => ({state, onRecover, onFinish, canControl, now}) => <section>
  {state.layout.modules.map(module => <button key={module.slot} disabled={!canControl || !!state.pending} onClick={() => onRecover({module})}>Remove</button>)}
  {state.pending && <><button disabled={state.pending.finishTime > BigInt(now)} onClick={onFinish}>Finish Installation</button><button onClick={() => onRecover({installation:state.pending})}>Cancel Installation</button></>}
</section>);
const building = { id: 10, label: 5, Building: { buildingType: Building.IDS.WAREHOUSE } };
let state, execute, recheck;
beforeEach(() => {
  state = { enabled: true, layout: BuildingModule.getInitialLayout(Building.IDS.WAREHOUSE, { legacyEligible: true }), pending: null };
  execute = jest.fn().mockResolvedValue(undefined);
  recheck = jest.fn().mockResolvedValue({ status: 'allowed' });
  useBuildingModules.mockReturnValue({ data: state, refetch: jest.fn() });
  useCrewContext.mockReturnValue({ crew: { id: 7, label: 1 }, authorize: () => ({ status: 'allowed' }), recheckAuthorization: recheck });
});
const show = () => { const result = render(<ThemeProvider theme={{colors:{secondaryText:"#999"}}}><ChainTransactionContext.Provider value={{ execute, getStatus: () => 'ready' }}><BuildingModules building={building} /></ChainTransactionContext.Provider></ThemeProvider>); fireEvent.click(screen.getByText("Manage building")); return result; };
test('shows restoration provenance and does not promise recovery', () => {
  show();
  expect(screen.getByText('Installed · no material recovery')).toBeTruthy();
  fireEvent.click(screen.getByText('Remove'));
  expect(screen.getByText('No recovery')).toBeTruthy();
});
test('pending installation blocks additions and cannot finish early', () => {
  state.pending = { slot: 2, type: 'WAREHOUSE_CAPACITY', finishTime: 101n, operationId: 3n };
  show();
  expect(screen.getByText('Finish Installation').disabled).toBe(true);
  expect(screen.getByText('Remove').disabled).toBe(true);
  fireEvent.click(screen.getByText('Cancel Installation'));
  expect(screen.getByText('Cancel recovery')).toBeTruthy();
});
test('completion rechecks control and submits the exact operation identity', async () => {
  state.pending = { slot: 2, type: 'WAREHOUSE_CAPACITY', finishTime: 100n, operationId: 18446744073709551615n };
  show();
  fireEvent.click(screen.getByText('Finish Installation'));
  await waitFor(() => expect(execute).toHaveBeenCalledWith('ModuleInstallFinish', {
    building: { id: 10, label: 5 }, caller_crew: { id: 7, label: 1 }, operation_id: '18446744073709551615'
  }));
});
test('ownership changes prevent submission after the displayed permission check', async () => {
  state.pending = { slot: 2, type: 'WAREHOUSE_CAPACITY', finishTime: 100n, operationId: 3n };
  recheck.mockResolvedValue({ status: 'denied' });
  show();
  fireEvent.click(screen.getByText('Finish Installation'));
  await waitFor(() => expect(recheck).toHaveBeenCalled());
  expect(execute).not.toHaveBeenCalled();
});
