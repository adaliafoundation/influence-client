const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { renderHook, waitFor } = require('@testing-library/react');

jest.mock('~/appConfig', () => ({ appConfig: { get: () => '' } }), { virtual: true });
jest.mock('~/components/Icons', () => new Proxy({}, { get: () => () => null }), { virtual: true });
jest.mock('~/components/AnimatedIcons', () => ({ RandomEventIcon: () => null }), { virtual: true });
jest.mock('~/components/AddressLink', () => () => null, { virtual: true });
jest.mock('~/components/EntityLink', () => () => null, { virtual: true });
jest.mock('~/components/LotLink', () => () => null, { virtual: true });
jest.mock('~/components/EntityName', () => () => null, { virtual: true });
jest.mock('~/game/interface/hud/actionDialogs/components', () => ({}), { virtual: true });
jest.mock('./utils', () => ({}));
jest.mock('./api', () => ({ getEntityActivities: jest.fn() }));
jest.mock('./formatters', () => ({}));
jest.mock('~/lib/activities', () => jest.requireActual('./activities'), { virtual: true });
jest.mock('~/lib/api', () => jest.requireMock('./api'), { virtual: true });
jest.mock('~/hooks/useBlockTime', () => () => 100, { virtual: true });
let mockItems;
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: mockItems, dataUpdatedAt: 1, isLoading: false }),
  useQueryClient: () => ({})
}));
const activities = require('./activities').default;
const useBusyActivity = require('../hooks/useBusyActivity').default;

test('current prospecting work takes precedence over an older stationing activity', async () => {
  const sample = { event: { name: 'ProspectingSampleCommitted', returnValues: { readyAt: 200 } } };
  mockItems = [sample, { event: { name: 'CrewStationed', returnValues: {} } }];
  const { result } = renderHook(() => useBusyActivity({ label: 1, id: 136 }));
  await waitFor(() => expect(result.current.data?.event.name).toBe('ProspectingSampleCommitted'));
  const item = activities[result.current.data.event.name].getBusyItem(result.current.data);
  expect(item.label).toBe('Prospecting Sample');
  expect(item.icon).toBeTruthy();
});
