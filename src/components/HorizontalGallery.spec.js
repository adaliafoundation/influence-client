import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from 'styled-components';
import HorizontalGallery from './HorizontalGallery';

jest.mock('~/components/Badge', () => () => null, { virtual: true });
jest.mock('~/theme', () => ({ hexToRGB: () => '0, 100, 200' }), { virtual: true });
jest.mock('./Icons', () => ({ NextIcon: () => null, PreviousIcon: () => null }));
jest.mock('~/hooks/useStore', () => select => select({ dispatchEffectStartRequested: () => {} }), { virtual: true });
const theme = { colors: { main: '#00aacc', disabledText: '#888', brightMain: '#fff' } };
beforeEach(() => {
  global.ResizeObserver = class { observe() {} disconnect() {} };
  window.matchMedia = () => ({ matches: true });
});

test('reserves arrow slots, scrolls without selecting the row, and preserves the track on updates', () => {
  const rowClick = jest.fn();
  const wrapper = ({ children }) => <ThemeProvider theme={theme}><div onClick={rowClick}>{children}</div></ThemeProvider>;
  const view = render(<HorizontalGallery label="contributions"><span>Cement</span></HorizontalGallery>, { wrapper });
  const track = screen.getByRole('group', { name: 'contributions' });
  const previous = screen.getByLabelText('Previous contributions');
  const next = screen.getByLabelText('Next contributions');
  expect(previous).toBeDisabled();
  expect(next).toBeDisabled();
  Object.defineProperties(track, { clientWidth: { value: 100 }, scrollWidth: { value: 300 } });
  track.scrollBy = jest.fn();
  fireEvent.scroll(track);
  expect(next).toBeEnabled();
  fireEvent.click(next);
  expect(track.scrollBy).toHaveBeenCalledWith({ left: 80, behavior: 'instant' });
  expect(rowClick).not.toHaveBeenCalled();
  track.scrollLeft = 200;
  fireEvent.scroll(track);
  expect(previous).toBeEnabled();
  expect(next).toBeDisabled();
  view.rerender(<HorizontalGallery label="contributions"><span>Cement</span><span>Steel</span></HorizontalGallery>);
  expect(screen.getByRole('group')).toBe(track);
  expect(track.scrollLeft).toBe(200);
});
