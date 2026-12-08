const { TextEncoder, TextDecoder } = require('util');
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
const { Entity, Lot, Permission } = require('@influenceth/sdk');
const { recheckTransactionAuthorization } = require('./transactionAuthorization');
const crew = { label: 1, id: 1 };
const origin = { label: 5, id: 2 };
const dest = { label: 5, id: 3 };

describe.each(['TransitBetweenStart', 'TransitBetweenFinish', 'InitializeAndStartTransit'])('%s', system => {
  const ship = { label: Entity.IDS.SHIP, id: 10 };
  const asteroid = { label: Entity.IDS.ASTEROID, id: 1 };
  test.each([ship, asteroid])('derives the ship or escape module from crew location %j', async location => {
    const recheck = jest.fn(async () => ({ status: 'allowed', entities: [{ ...crew, Location: { location } }] }));
    expect((await recheckTransactionAuthorization(system, { caller_crew: crew }, recheck)).status).toBe('allowed');
    const target = location === ship ? ship : crew;
    expect(recheck).toHaveBeenLastCalledWith('controls', [crew, target], [crew, target]);
  });
  test.each(['denied', 'unresolved'])('preserves %s ship controls', async status => {
    const recheck = jest.fn().mockResolvedValueOnce({ status: 'allowed', entities: [{ ...crew, Location: { location: ship } }] })
      .mockResolvedValueOnce({ status });
    expect((await recheckTransactionAuthorization(system, { caller_crew: crew }, recheck)).status).toBe(status);
  });
  test('waits for missing location data', async () => {
    const recheck = jest.fn(async () => ({ status: 'allowed', entities: [crew] }));
    expect((await recheckTransactionAuthorization(system, { caller_crew: crew }, recheck)).status).toBe('unresolved');
  });
  test('rejects a location change during the check', async () => {
    const recheck = jest.fn().mockResolvedValueOnce({ status: 'allowed', entities: [{ ...crew, Location: { location: ship } }] })
      .mockResolvedValueOnce({ status: 'allowed', entities: [{ ...crew, Location: { location: asteroid } }] });
    expect((await recheckTransactionAuthorization(system, { caller_crew: crew }, recheck)).status).toBe('unresolved');
  });
});
test('delivery send rechecks both removal and addition', async () => {
  const recheck = jest.fn(async () => ({ status: 'allowed' }));
  await recheckTransactionAuthorization('SendDelivery', { caller_crew: crew, origin, dest }, recheck);
  expect(recheck).toHaveBeenNthCalledWith(1, 'can', [crew, origin, Permission.IDS.REMOVE_PRODUCTS], [crew, origin]);
  expect(recheck).toHaveBeenNthCalledWith(2, 'can', [crew, dest, Permission.IDS.ADD_PRODUCTS], [crew, dest]);
});
test.each(['denied', 'unresolved'])('a %s submission check stops the transaction preflight', async (status) => {
  const recheck = jest.fn(async () => ({ status }));
  expect((await recheckTransactionAuthorization('SendDelivery', { caller_crew: crew, origin, dest }, recheck)).status).toBe(status);
  expect(recheck).toHaveBeenCalledTimes(1);
});

test.each(['StartPrepaidAgreementAuction', 'CancelPrepaidAgreementAuction'])('%s checks asteroid controls instead of exact controller identity', async (key) => {
  const lot = { label: Entity.IDS.LOT, id: Lot.toId(1, 1), UseLot: crew };
  const recheck = jest.fn(async () => ({ status: 'denied', entities: [lot] }))
    .mockResolvedValueOnce({ status: 'allowed', entities: [lot] });
  const asteroid = { label: Entity.IDS.ASTEROID, id: 1 };
  expect((await recheckTransactionAuthorization(key, { caller_crew: crew, lot }, recheck)).status).toBe('allowed');
  expect(recheck).toHaveBeenNthCalledWith(1, 'controls', [crew, asteroid], [crew, asteroid, lot]);
});
test.each(['allowed', 'unresolved'])('a tenant with %s access prevents starting a lot auction despite an expired lease', async (status) => {
  const lot = { label: Entity.IDS.LOT, id: Lot.toId(1, 1), UseLot: crew };
  const recheck = jest.fn().mockResolvedValueOnce({ status: 'allowed', entities: [lot] })
    .mockResolvedValueOnce({ status, entities: [lot] });
  expect((await recheckTransactionAuthorization('StartPrepaidAgreementAuction', { caller_crew: crew, lot }, recheck)).status)
    .toBe(status === 'allowed' ? 'denied' : 'unresolved');
});

test('escrow buy-order creation applies the underlying inventory permission checks', async () => {
  const recheck = jest.fn(async () => ({ status: 'allowed' }));
  await recheckTransactionAuthorization('EscrowDepositAndCreateBuyOrder', { caller_crew: crew, exchange: origin, storage: dest }, recheck);
  expect(recheck).toHaveBeenNthCalledWith(1, 'can', [crew, origin, Permission.IDS.LIMIT_BUY], [crew, origin]);
  expect(recheck).toHaveBeenNthCalledWith(2, 'can', [crew, dest, Permission.IDS.ADD_PRODUCTS], [crew, dest]);
});
test('bulk purchases stop when a later destination permission is unresolved', async () => {
  const recheck = jest.fn().mockResolvedValue({ status: 'allowed' })
    .mockResolvedValueOnce({ status: 'allowed' }).mockResolvedValueOnce({ status: 'allowed' })
    .mockResolvedValueOnce({ status: 'allowed' }).mockResolvedValueOnce({ status: 'unresolved' });
  const orders = [1, 2, 3].map((id) => ({ caller_crew: crew, exchange: origin, destination: { ...dest, id } }));
  expect((await recheckTransactionAuthorization('BulkFillSellOrder', orders, recheck)).status).toBe('unresolved');
  expect(recheck).toHaveBeenCalledTimes(4);
});

test.each(['RecruitAdalian', 'InitializeArvadian'])('%s checks an existing crew without inventing permission for a new crew', async (key) => {
  const recheck = jest.fn(async () => ({ status: 'denied' }));
  expect((await recheckTransactionAuthorization(key, { caller_crew: crew, station: dest }, recheck)).status).toBe('denied');
  expect(recheck).toHaveBeenCalledWith('can', [crew, dest, Permission.IDS.RECRUIT_CREWMATE], [crew, dest]);
  recheck.mockClear();
  await recheckTransactionAuthorization(key, { caller_crew: { ...crew, id: 0 }, station: dest }, recheck);
  expect(recheck).not.toHaveBeenCalled();
});

const { evaluateAuthorization } = require('./authorization');
const permissionRecord = (label, id, components = {}) => ({
  label, id, Control: null, PublicPolicies: [], WhitelistAgreements: [], WhitelistAccountAgreements: [],
  PrepaidAgreements: [], ContractAgreements: [], ...components
});
test.each(['ProspectingStart', 'ProspectingSample'])('%s uses contract lot-access rules for the campaign origin', async key => {
  const acting = permissionRecord(Entity.IDS.CREW, 136, { Crew: { delegatedTo: '0x123' } });
  const lot = permissionRecord(Entity.IDS.LOT, Lot.toId(1, 1589198), {
    UseLot: acting,
    PrepaidAgreements: [{ permission: Permission.IDS.USE_LOT, permitted: acting,
      endTime: 1728462361, noticeTime: 0, noticePeriod: 2592000 }]
  });
  const asteroid = permissionRecord(Entity.IDS.ASTEROID, 1);
  const inventory = permissionRecord(Entity.IDS.BUILDING, 9, { Control: { controller: acting } });
  const entities = [acting, lot, asteroid, inventory];
  const recheck = jest.fn(async (method, args) => evaluateAuthorization({
    method, args, entities, blockTime: 1796380000
  }));
  const vars = { caller_crew: acting, ...(key === 'ProspectingStart'
    ? { origin: lot } : { campaign_origin: lot, origin: inventory }) };
  expect((await recheckTransactionAuthorization(key, vars, recheck)).status).toBe('denied');
  expect(recheck).toHaveBeenLastCalledWith('lotUsage', [acting, lot], [acting, lot]);
  asteroid.PublicPolicies = [{ permission: Permission.IDS.USE_LOT }];
  expect((await recheckTransactionAuthorization(key, vars, recheck)).status).toBe('allowed');
  const tenant = permissionRecord(Entity.IDS.CREW, 137, { Crew: { delegatedTo: '0x456' } });
  entities.push(tenant);
  lot.UseLot = tenant;
  lot.PrepaidAgreements = [{ permission: Permission.IDS.USE_LOT, permitted: tenant,
    endTime: 1796381000, noticeTime: 0, noticePeriod: 0 }];
  expect(await recheckTransactionAuthorization(key, vars, recheck))
    .toMatchObject({ status: 'denied', reason: 'active-tenant-precedence' });
});

test('batched delivery preflight checks every source and stops on a later permission failure', async () => {
  const secondOrigin = { label: 5, id: 4 };
  const recheck = jest.fn(async (_intent, [, target]) => ({ status: target.id === secondOrigin.id ? 'denied' : 'allowed' }));
  const vars = [origin, secondOrigin].map(source => ({ caller_crew: crew, origin: source, dest }));
  expect((await recheckTransactionAuthorization('SendDelivery', vars, recheck)).status).toBe('denied');
  expect(recheck).toHaveBeenLastCalledWith('can', [crew, secondOrigin, Permission.IDS.REMOVE_PRODUCTS], [crew, secondOrigin]);
});
