const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { render, screen, fireEvent } = require('@testing-library/react');
const { Building, Entity, Lot, Permission } = require('@influenceth/sdk');
const definition = require('./FormLotLeaseAgreement').default;
const FormAgreement = require('./FormAgreement').default.Component;
let mockAsteroid, mockLot, mockPolicy, mockAuthorize;
const mockCrew = { id: 7, label: Entity.IDS.CREW };
const mockDispatch = jest.fn();
jest.mock('~/hooks/useCrewContext', () => () => ({ crew: mockCrew, authorize: mockAuthorize }), { virtual: true });
jest.mock('~/hooks/useAsteroid', () => () => ({ data: mockAsteroid }), { virtual: true });
jest.mock('~/hooks/useBlockTime', () => () => 1800000000, { virtual: true });
jest.mock('~/hooks/useSimulationEnabled', () => () => false, { virtual: true });
jest.mock('~/hooks/actionManagers/useAgreementManager', () => () => ({ currentPolicy: mockPolicy }), { virtual: true });
jest.mock('~/hooks/useStore', () => select => select({ dispatchActionDialog: mockDispatch }), { virtual: true });
jest.mock('~/hooks/useCoachmarkRefSetter', () => () => () => {}, { virtual: true });
jest.mock('~/contexts/CoachmarkContext', () => ({ COACHMARK_IDS: {} }), { virtual: true });
jest.mock('~/components/Icons', () => new Proxy({}, { get: () => () => null }), { virtual: true });
jest.mock('~/theme', () => ({ colors: { red: 'red' } }), { virtual: true });
jest.mock('~/lib/utils', () => ({ daysToSeconds: n => n * 86400, formatFixed: String, safeBigInt: n => BigInt(n || 0) }), { virtual: true });
jest.mock('~/lib/priceUtils', () => ({ TOKEN: { SWAY: 'sway' }, TOKEN_SCALE: { sway: 1e6 } }), { virtual: true });
jest.mock('~/lib/starterPacks', () => ({ STARTER_LOT_LEASE_TERM: 2592000, isStarterLotLeaseCandidate: () => false }), { virtual: true });
jest.mock('~/lib/leaseUtils', () => jest.requireActual('../../../../lib/leaseUtils'), { virtual: true });
jest.mock('./ActionButton', () => require('react').forwardRef((props, ref) => <button ref={ref} disabled={props.flags.disabled} onClick={props.onClick}>{props.label}</button>));
beforeEach(() => {
  mockDispatch.mockClear();
  mockAuthorize = () => ({ status: 'denied' });
  mockAsteroid = { Control: { controller: { id: 9 } }, PrepaidAgreementAuctionSet: { mode: Permission.AUCTION_MODES.AUTO, gracePeriod: 0 } };
  mockLot = { id: Lot.toId(1, 123), label: Entity.IDS.LOT, UseLot: { tenant: mockCrew },
    PrepaidAgreements: [{ permitted: mockCrew, permission: Permission.IDS.USE_LOT, startTime: 1700000000,
      endTime: 1701000000, noticeTime: 0, noticePeriod: 0, rate: 2000000 }],
    building: { Building: { status: Building.CONSTRUCTION_STATUSES.OPERATIONAL }, Control: { controller: mockCrew } } };
  mockLot.PrepaidPolicies = [{ permission: Permission.IDS.USE_LOT, rate: 3000000, initialTerm: 86400, noticePeriod: 0 }];
  mockPolicy = { policyType: Permission.POLICY_IDS.PREPAID, policyDetails: { rate: 3, initialTerm: 1 } };
});
test('shows restoration in the action bar even if creating a new lease is restricted', () => {
  mockAuthorize = () => ({ status: 'allowed' });
  expect(definition.isVisible({ asteroid: mockAsteroid, lot: mockLot, crew: mockCrew, blockTime: 1800000000, authorize: mockAuthorize })).toBe(true);
  render(<definition.Component lot={mockLot} />);
  fireEvent.click(screen.getByRole('button', { name: /Restore Expired Lease/ }));
  expect(mockDispatch).toHaveBeenCalledWith('FORM_AGREEMENT', expect.objectContaining({ leaseChoice: 'restore' }));
});
test.each(['action bar', 'Lot Permissions'])('recommends and opens a cheaper new lease from %s', entry => {
  mockPolicy.policyDetails.rate = 1;
  render(entry === 'action bar' ? <definition.Component lot={mockLot} /> : <FormAgreement entity={mockLot} permission={Permission.IDS.USE_LOT} />);
  fireEvent.click(screen.getByRole('button', { name: /Lease Auctioned Lot/ }));
  expect(mockDispatch).toHaveBeenCalledWith('FORM_AGREEMENT', expect.objectContaining({ leaseChoice: 'new', leaseTerm: 30 * 86400 }));
});
