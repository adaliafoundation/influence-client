import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { ThemeProvider } from 'styled-components';
import MaterialSources from './MaterialSources';

const mockRequirements = [{ product: 1, amount: 10 }];
const mockInitial = [{ id: 1, label: 5, slot: 2 }];
const mockChosen = [...mockInitial, { id: 2, label: 5, slot: 2 }];
let mockPickerProps;
jest.mock('~/hooks/useMaterialSources', () => () => ({ sources: [], missing: [], loading: false }), { virtual: true });
jest.mock('./AssetBlock', () => ({ children }) => <div>{children}</div>);
jest.mock('./Icons', () => ({ CloseIcon: () => null }));
jest.mock('./ButtonAlt', () => ({ children, ...props }) => <button {...props}>{children}</button>);
jest.mock('./EntityName', () => ({ id }) => <span>Source {id}</span>);
jest.mock('./WarningAlert', () => ({ children }) => <div>{children}</div>);
jest.mock('~/game/interface/hud/actionDialogs/components', () => ({
  formatResourceAmount: String,
  InventorySelectionDialog: props => {
    mockPickerProps = props;
    return props.open ? <button onClick={() => { props.onSelected(mockChosen); props.onClose(); }}>Apply sources</button> : null;
  }
}), { virtual: true });

test('opens the shared picker with the full recipe and current selections, then replaces selections together', () => {
  function Form() {
    const [selections, setSelections] = useState(mockInitial);
    return <MaterialSources requirements={mockRequirements} selections={selections} onChange={setSelections} />;
  }
  render(<ThemeProvider theme={{ colors: { main: '#00aacc' } }}><Form /></ThemeProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Add Inventory' }));
  expect(mockPickerProps.requirements).toBe(mockRequirements);
  expect(mockPickerProps.initialSelections).toEqual(mockInitial);
  fireEvent.click(screen.getByRole('button', { name: 'Apply sources' }));
  expect(screen.getAllByText('Source 1')).toHaveLength(1);
  expect(screen.getByText('Source 2')).toBeVisible();
  expect(mockPickerProps.open).toBe(false);
});
