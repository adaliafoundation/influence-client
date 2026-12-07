const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { render, screen, fireEvent } = require('@testing-library/react');
const { useQuery } = require('@tanstack/react-query');
const { Lot, Prospecting } = require('@influenceth/sdk');
const definition = require('./OngoingProspecting').default;
const Button = definition.Component;
const mockOpen = jest.fn(), mockSelect = jest.fn(), mockToggle = jest.fn(), mockMenu = jest.fn();
const mockProvider = {};
let mockOnchain = true;

jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }));
jest.mock('~/appConfig', () => ({ appConfig: { get: () => '0x456' } }), { virtual: true });
jest.mock('~/components/Icons', () => ({ NewCoreSampleIcon: () => null }), { virtual: true });
jest.mock('~/hooks/useSession', () => () => ({ provider: mockProvider, accountAddress: '0x123', chainId: 'chain' }), { virtual: true });
jest.mock('~/hooks/useStore', () => select => select({
  dispatchResourceMapSelect: mockSelect, dispatchResourceMapToggle: mockToggle, dispatchHudMenuOpened: mockMenu
}), { virtual: true });
jest.mock('../../../prospecting/store', () => ({
  useProspecting: select => select({ open: mockOpen }), prospectingOnchain: () => mockOnchain
}));
jest.mock('./ActionButton', () => props => <button disabled={props.flags.disabled} onClick={props.onClick}>{props.label}</button>);

const props = { asteroid: { id: 1 }, lot: { id: Lot.toId(1, 1589198) }, crew: { id: 136, _ready: false } };
let campaign;
beforeEach(() => {
  mockOnchain = true;
  campaign = { id: '1', resource: 1, crew: { id: '136' }, owner: '0x123', closed: false, pending: true };
  useQuery.mockReturnValue({ data: campaign });
});

test('reopens the ongoing campaign with the sampling action even while the crew is busy', () => {
  render(<Button {...props} />);
  const button = screen.getByRole('button', { name: 'Continue Water Prospecting' });
  expect(button).toBeEnabled();
  fireEvent.click(button);
  expect(mockOpen).toHaveBeenCalledWith(1, 1589198, 1);
  expect(mockSelect).toHaveBeenCalledWith(1);
  expect(mockToggle).toHaveBeenCalledWith(true);
  expect(mockMenu).toHaveBeenCalledWith('LOT_PROSPECTING');
});

test.each([null, { closed: true }, { owner: '0x789' }, { crew: { id: '137' } }])('does not expose another crew or closed campaign: %j', changes => {
  useQuery.mockReturnValue({ data: changes && { ...campaign, ...changes } });
  render(<Button {...props} />);
  expect(screen.queryByRole('button')).toBeNull();
});

test('looks up the selected origin without requiring private data to be unlocked', async () => {
  const game = { origin: jest.fn(async () => '1'), campaign: jest.fn(async () => campaign) };
  const create = jest.spyOn(Prospecting.Game, 'createClient').mockReturnValue(game);
  try {
    render(<Button {...props} />);
    const options = useQuery.mock.calls.at(-1)[0];
    expect(await options.queryFn()).toBe(campaign);
    expect(game.origin).toHaveBeenCalledWith({ label: 4, id: props.lot.id });
    game.origin.mockResolvedValue('0');
    expect(await options.queryFn()).toBeNull();
    expect(game.campaign).toHaveBeenCalledTimes(1);
  } finally { create.mockRestore(); }
});

test('shows the shortcut only for a selected lot in live prospecting', () => {
  expect(definition.isVisible(props)).toBe(true);
  expect(definition.isVisible({ ...props, simulation: {} })).toBe(false);
  expect(definition.isVisible({ ...props, lot: null })).toBe(false);
  mockOnchain = false;
  expect(definition.isVisible(props)).toBe(false);
});
