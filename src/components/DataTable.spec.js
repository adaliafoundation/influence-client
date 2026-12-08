import { ThemeProvider } from 'styled-components';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import DataTable from './DataTable';

jest.mock('./Icons', () => ({ TriangleDownIcon: () => null, TriangleUpIcon: () => null }));
jest.mock('~/lib/actionItem', () => ({ itemColors: {} }), { virtual: true });
jest.mock('~/lib/utils', () => ({ reactBool: value => value ? 'true' : undefined }), { virtual: true });

test('virtualized rows update selection and sorting without remounting their contents', () => {
  const mount = jest.fn();
  const unmount = jest.fn();
  function Content({ id, selected }) {
    useEffect(() => { mount(id); return () => unmount(id); }, [id]);
    return <span>{id}: {selected ? 'selected' : 'idle'}</span>;
  }
  const rows = Array.from({ length: 5000 }, (_, id) => ({ id }));
  const columns = [{ key: 'id', label: 'ID', selector: (row, props) => <Content id={row.id} selected={props.isSelected} /> }];
  const wrapper = ({ children }) => <ThemeProvider theme={{ colors: { mainRGB: "0, 100, 200" }, cursors: { active: "pointer" } }}>{children}</ThemeProvider>;
  const view = render(<DataTable data={rows} columns={columns} keyField="id" getRowProps={() => ({ isSelected: false })} />, { wrapper });
  const initialMounts = mount.mock.calls.length;
  expect(initialMounts).toBeGreaterThan(0);
  expect(initialMounts).toBeLessThan(40);
  view.rerender(<DataTable data={rows} columns={columns} keyField="id" sortField="id" sortDirection="desc" getRowProps={row => ({ isSelected: row.id === 0 })} />);
  expect(screen.getByText('0: selected')).toBeTruthy();
  expect(mount).toHaveBeenCalledTimes(initialMounts);
  expect(unmount).not.toHaveBeenCalled();
  view.unmount();
  expect(unmount).toHaveBeenCalledTimes(initialMounts);
});

test('expanded inventory rows retain input focus and initialize from existing selections', () => {
  const columns = [
    { key: 'name', label: 'Inventory', selector: row => row.name },
    { key: '_expandable', skip: true, selector: row => <input aria-label="Quantity" value={row.amount} onChange={() => {}} /> }
  ];
  const wrapper = ({ children }) => <ThemeProvider theme={{ colors: { mainRGB: '0,100,200' }, cursors: { active: 'pointer' } }}>{children}</ThemeProvider>;
  const props = { columns, keyField: 'id', getRowProps: () => ({ initialExpanded: true }) };
  const view = render(<DataTable {...props} data={[{ id: 1, name: 'Warehouse', amount: 1 }]} />, { wrapper });
  const input = screen.getByLabelText('Quantity');
  input.focus();
  view.rerender(<DataTable {...props} data={[{ id: 1, name: 'Warehouse', amount: 12 }]} />);
  expect(screen.getByLabelText('Quantity')).toBe(input);
  expect(input.value).toBe('12');
  expect(document.activeElement).toBe(input);
});
