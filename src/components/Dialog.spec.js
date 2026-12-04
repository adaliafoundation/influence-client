const mockDialogMounted = jest.fn();
jest.mock('~/hooks/useStore', () => selector => selector({ dispatchDialogMounted: mockDialogMounted }), { virtual: true });
import React from 'react';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from 'styled-components';
import Dialog from './Dialog';

test('dialogs opened in transformed panels mount outside the panel', () => {
  const { unmount } = render(<ThemeProvider theme={{ colors: { contentBackdrop: '#000' } }}>
    <div data-testid="panel" style={{ transform: 'translateX(0)' }}>
      <Dialog aria-label="Module installation"><button>Install</button></Dialog>
    </div>
  </ThemeProvider>);
  const backdrop = screen.getByLabelText('Module installation');
  expect(backdrop.parentElement).toBe(document.body);
  expect(screen.getByTestId('panel').contains(screen.getByText('Install'))).toBe(false);
  expect(mockDialogMounted).toHaveBeenLastCalledWith(1);
  unmount();
  expect(mockDialogMounted).toHaveBeenLastCalledWith(-1);
  expect(document.body.contains(backdrop)).toBe(false);
});
