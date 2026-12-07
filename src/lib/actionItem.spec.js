const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Lot, Product } = require('@influenceth/sdk');
const { formatActionItem } = require('./actionItem');

jest.mock('~/components/Icons', () => new Proxy({}, { get: () => () => null }), { virtual: true });
jest.mock('~/components/AnimatedIcons', () => ({ RandomEventIcon: () => null }), { virtual: true });
jest.mock('~/lib/formatters', () => ({}), { virtual: true });
jest.mock('~/lib/utils', () => ({}), { virtual: true });
jest.mock('~/theme', () => ({ colors: {}, hexToRGB: () => '' }), { virtual: true });

test.each(['pending', 'failed'])('formats a %s campaign start with its icon, resource and origin', type => {
  const origin = { label: 4, id: Lot.toId(1, 1589198) };
  const formatted = formatActionItem({ type, key: 'ProspectingStart',
    vars: { origin, resource: Product.IDS.WATER } });
  expect(formatted).toMatchObject({ label: 'Start Water Prospecting', asteroidId: 1,
    lotId: origin.id, resourceId: Product.IDS.WATER });
  expect(formatted.icon).toBeTruthy();
  const openDialog = jest.fn();
  formatted.onClick({ openDialog });
  expect(openDialog).toHaveBeenCalledWith('NEW_CORE_SAMPLE', { preselect: { resourceId: Product.IDS.WATER } });
});
