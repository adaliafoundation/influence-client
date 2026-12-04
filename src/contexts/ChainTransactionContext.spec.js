import { appConfig } from '~/appConfig';
import { flushSync } from 'react-dom';
import React, { useContext } from 'react';
import { act, render } from '@testing-library/react';
import ChainTransactionContext, { ChainTransactionProvider } from './ChainTransactionContext';
import useSession from '~/hooks/useSession';
import useStore from '~/hooks/useStore';
import useWalletCrews from '~/hooks/useWalletCrews';
import useWalletPurchasableBalances from '~/hooks/useWalletPurchasableBalances';
import api from '~/lib/api';
import TransactionFeePrompt from '~/components/TransactionFeePrompt';
import LogisticsPrompt from '~/components/LogisticsPrompt';
import { quoteTransactionLogistics } from '~/lib/transactionLogistics';
import { executePaidTransaction, preparePaidTransactionFee, executeReviewedTransaction } from '~/lib/transactionFees';
import { createUserPaidAccount } from '~/lib/paymaster';
import { isWalletAccountLocked } from '~/lib/walletLock';

jest.mock('@influenceth/sdk', () => ({
  Address: { areEqual: (a, b) => a === b, toStandard: value => value }, Entity: { IDS: {} },
  Logistics: { requiresConfirmation: delay => delay >= 3600n },
  System: { getFormattedCall: jest.fn(), Systems: { ChangeName: {}, PurchaseAdalian: {} }, getApproveErc20Call: (amount, token, spender) => ({ contractAddress: token, entrypoint: 'approve', calldata: [spender, String(amount), '0'] }), getRunSystemCall: () => ({ contractAddress: '0x1', entrypoint: 'run_system', calldata: [] }) }
}));
jest.mock('starknet', () => ({ stark: { resourceBoundsToEstimateFeeResponse: () => ({ overall_fee: 24n }) }, num: { toHex: value => value }, uint256: { uint256ToBN: ({ low }) => BigInt(low) } }));
jest.mock('@avnu/avnu-sdk', () => ({}));
jest.mock('@tanstack/react-query', () => {
  const client = { invalidateQueries: jest.fn() };
  return { useQueryClient: () => client };
});
jest.mock('~/appConfig', () => ({ appConfig: { get: jest.fn() } }), { virtual: true });
jest.mock('~/components/LogisticsPrompt', () => jest.fn(() => null), { virtual: true });
jest.mock('~/lib/transactionLogistics', () => ({ quoteTransactionLogistics: jest.fn().mockResolvedValue(null) }), { virtual: true });
jest.mock('~/components/TransactionFeePrompt', () => jest.fn(() => null), { virtual: true });
jest.mock('~/hooks/useSession', () => jest.fn(), { virtual: true });
jest.mock('~/hooks/useStore', () => jest.fn(), { virtual: true });
jest.mock('~/hooks/useSimulationEnabled', () => () => false, { virtual: true });
jest.mock('~/hooks/useActivitiesContext', () => {
  const activities = [];
  return () => activities;
}, { virtual: true });
jest.mock('~/hooks/useCrewContext', () => {
  const crew = { crew: {}, recheckAuthorization: jest.fn() };
  return () => crew;
}, { virtual: true });
jest.mock('~/hooks/useSwapQuote', () => ({ useUsdcPerEth: () => ({ data: 1 }) }), { virtual: true });
jest.mock('~/hooks/useWalletCrews', () => jest.fn(), { virtual: true });
jest.mock('~/hooks/useWalletPurchasableBalances', () => jest.fn(), { virtual: true });
jest.mock('~/hooks/useWalletTokenBalance', () => ({ useSwayBalance: () => ({ data: 0n }), useUSDCBalance: () => ({ data: 0n }) }), { virtual: true });
jest.mock('~/lib/api', () => ({ getConstants: jest.fn(), getSwapQuote: jest.fn(), getPaymasterEligibility: jest.fn() }), { virtual: true });
jest.mock('~/lib/transactionFees', () => ({ executePaidTransaction: jest.fn(), preparePaidTransactionFee: jest.fn(), executeReviewedTransaction: jest.fn() }), { virtual: true });
jest.mock('~/lib/escrow', () => ({}), { virtual: true });
jest.mock('~/lib/paymaster', () => ({ createUserPaidAccount: jest.fn(), isPaymasterUnavailable: () => false, isSponsorshipUnavailable: error => error?.code === 'SPONSORSHIP_NOT_ELIGIBLE' }), { virtual: true });
jest.mock('~/lib/deliveryAuthorization', () => ({}), { virtual: true });
jest.mock('~/lib/missionObservation', () => ({ observeNativeMissionCall: async ({ call }) => ({ calls: [call], candidates: [] }) }), { virtual: true });
jest.mock('~/lib/colonizationMissions', () => ({}), { virtual: true });
jest.mock('~/lib/transactionAuthorization', () => ({ recheckTransactionAuthorization: async () => ({ status: 'allowed' }) }), { virtual: true });
jest.mock('~/lib/starterMissions', () => ({ MISSION_SYSTEMS: new Set() }), { virtual: true });
jest.mock('~/lib/utils', () => ({ safeBigInt: BigInt, cleanseTxHash: tx => tx.transaction_hash }), { virtual: true });
jest.mock('~/lib/priceUtils', () => ({ TOKEN: { USDC: '0x1', SWAY: '0x2' } }), { virtual: true });
jest.mock('~/lib/wallets', () => ({ getWalletLabel: () => 'Ready' }), { virtual: true });
jest.mock('~/lib/walletLock', () => ({ isWalletAccountLocked: jest.fn() }), { virtual: true });

let session, state, chain;
const Probe = () => { chain = useContext(ChainTransactionContext); return null; };
const tree = () => <ChainTransactionProvider><Probe /></ChainTransactionProvider>;
const account = { address: '0x123' };
beforeEach(() => {
  jest.clearAllMocks();
  quoteTransactionLogistics.mockResolvedValue(null);
  useWalletPurchasableBalances.mockReturnValue({ data: {} });
  useWalletCrews.mockReturnValue({ data: [] });
  appConfig.get.mockReset();
  api.getPaymasterEligibility.mockResolvedValue({ deployment: true, invoke: true });
  session = {
    accountAddress: '0x123', authenticated: true, walletReadyForTransactions: true, walletCapabilities: {}, walletId: 'argentX',
    login: jest.fn().mockResolvedValue(),
    refreshWalletConnection: jest.fn().mockResolvedValue(false),
    getTransactionAccount: jest.fn(async account => account)
  };
  state = { gameplay: {}, pendingTransactions: [], dispatchAlertLogged: jest.fn(), dispatchPendingTransaction: jest.fn(), dispatchFailedTransaction: jest.fn() };
  useSession.mockImplementation(() => session);
  useStore.mockImplementation(selector => selector(state));
  useStore.getState = () => state;
  state.dispatchPaidFeesAcknowledged = jest.fn(address => {
    state.paidFeeAcknowledgements = { ...state.paidFeeAcknowledgements, [address]: true };
  });
  executePaidTransaction.mockResolvedValue({ transaction_hash: '0xabc' });
  isWalletAccountLocked.mockResolvedValue(false);
});

test.each(['system', 'direct', 'deployment'])('asks the user to connect before %s actions', async (action) => {
  render(tree());
  await act(async () => {
    if (action === 'system') await chain.execute('ChangeName', {});
    if (action === 'direct') await chain.executeCalls([{ contractAddress: '0x1', entrypoint: 'transfer', calldata: [] }]);
    if (action === 'deployment') await expect(chain.deployAccount()).rejects.toThrow('Please try again after connecting');
  });
  expect(state.dispatchAlertLogged).toHaveBeenCalledWith({
    type: 'WalletConnectionRequired',
    data: { walletName: 'Ready', address: '0x123' },
    level: 'warning',
  });
  expect(session.login).not.toHaveBeenCalled();
  expect(executePaidTransaction).not.toHaveBeenCalled();
  expect(chain.promptingTransaction).toBe(false);
});

test('shows the account message when a connected wallet becomes locked', async () => {
  session.walletAccount = account;
  isWalletAccountLocked.mockResolvedValue(true);
  render(tree());
  await act(async () => { await chain.execute('ChangeName', {}); });
  expect(state.dispatchAlertLogged).toHaveBeenCalledWith(expect.objectContaining({
    data: { walletName: 'Ready', address: '0x123' },
  }));
  expect(session.login).not.toHaveBeenCalled();
  expect(executePaidTransaction).not.toHaveBeenCalled();
  expect(chain.promptingTransaction).toBe(false);
});

test.each([false, true])('returns a wallet connection failure without adding history and allows retry (connected: %s)', async (connected) => {
  session.walletAccount = connected ? account : undefined;
  isWalletAccountLocked.mockResolvedValue(true);
  const { rerender } = render(tree());
  const vars = { name: 'New name' };
  const meta = { asteroidId: 1 };
  let result;
  await act(async () => { result = await chain.execute('ChangeName', vars, meta); });
  expect(result).toEqual({ status: 'failed' });
  expect(state.dispatchFailedTransaction).not.toHaveBeenCalled();
  expect(state.dispatchAlertLogged).toHaveBeenCalledTimes(1);
  expect(state.dispatchPendingTransaction).not.toHaveBeenCalled();
  expect(chain.promptingTransaction).toBe(false);

  session = { ...session, walletAccount: account };
  isWalletAccountLocked.mockResolvedValue(false);
  rerender(tree());
  await act(async () => { result = await chain.execute('ChangeName', vars, meta); });
  expect(result).toEqual({ status: 'submitted', txHash: '0xabc' });
  expect(executePaidTransaction).toHaveBeenCalledTimes(1);
});

test.each(['system', 'direct'])('silently restores the wallet and retries the %s action with fresh state', async (kind) => {
  session.isDeployed = true;
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(1) };
  const { rerender } = render(tree());
  session.refreshWalletConnection.mockImplementation(async () => {
    session = { ...session, walletAccount: account };
    flushSync(() => rerender(tree()));
    return true;
  });
  let result;
  await act(async () => {
    result = kind === 'system'
      ? await chain.execute('ChangeName', {})
      : await chain.executeCalls([{ contractAddress: '0x1', entrypoint: 'transfer', calldata: [] }]);
  });
  expect(result).toEqual(kind === 'system'
    ? { status: 'submitted', txHash: '0xabc' }
    : { transaction_hash: '0xabc' });
  expect(session.refreshWalletConnection).toHaveBeenCalledTimes(1);
  expect(session.login).not.toHaveBeenCalled();
  expect(state.dispatchAlertLogged).not.toHaveBeenCalled();
  expect(state.dispatchFailedTransaction).not.toHaveBeenCalled();
  expect(executePaidTransaction).toHaveBeenCalledTimes(1);
});

test('uses the normal unlock check for an already connected wallet', async () => {
  session.walletAccount = account;
  render(tree());
  await act(async () => { await chain.execute('ChangeName', {}); });
  expect(session.login).not.toHaveBeenCalled();
  expect(isWalletAccountLocked).toHaveBeenCalledWith(account);
  expect(executePaidTransaction).toHaveBeenCalledTimes(1);
});

test('requires a fresh action after the wallet finishes connecting', async () => {
  session.walletAccount = account;
  session.walletReadyForTransactions = false;
  const { rerender } = render(tree());
  await act(async () => { await chain.execute('ChangeName', {}); });
  expect(executePaidTransaction).not.toHaveBeenCalled();
  expect(chain.promptingTransaction).toBe(false);

  session = { ...session, walletReadyForTransactions: true };
  rerender(tree());
  expect(executePaidTransaction).not.toHaveBeenCalled();
  await act(async () => { await chain.execute('ChangeName', {}); });
  expect(executePaidTransaction).toHaveBeenCalledTimes(1);
});

test('does not open a wallet for an empty direct call', async () => {
  render(tree());
  await act(async () => { await chain.executeCalls([]); });
  expect(session.login).not.toHaveBeenCalled();
  expect(chain.promptingTransaction).toBe(false);
});

test('rejects a wallet response without a transaction hash', async () => {
  session.walletAccount = account;
  executePaidTransaction.mockResolvedValue({});
  render(tree());
  await act(async () => { await chain.execute('ChangeName', {}); });
  expect(state.dispatchPendingTransaction).not.toHaveBeenCalled();
  expect(state.dispatchFailedTransaction).toHaveBeenCalled();
  expect(chain.promptingTransaction).toBe(false);
});

test('clears prompting when unlocking unexpectedly throws', async () => {
  session.walletAccount = account;
  isWalletAccountLocked.mockRejectedValue(new Error('Wallet disconnected'));
  render(tree());
  await act(async () => { await chain.execute('ChangeName', {}); });
  expect(chain.promptingTransaction).toBe(false);
  expect(executePaidTransaction).not.toHaveBeenCalled();
});

test('does not restart a successful receipt waiter while waiting for indexing', async () => {
  session.walletAccount = account;
  session.isDeployed = true;
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(0), waitForTransaction: jest.fn().mockResolvedValue({ execution_status: 'SUCCEEDED' }) };
  state.pendingTransactions = [{ key: 'ChangeName', vars: {}, txHash: '0xabc', timestamp: Date.now() }];
  const { rerender } = render(tree());
  await act(async () => {});
  session = { ...session, walletAccount: { ...account } };
  rerender(tree());
  await act(async () => {});
  expect(session.provider.waitForTransaction).toHaveBeenCalledTimes(1);
});

test('limits receipt recovery across fast blocks and does not overlap slow RPC calls', async () => {
  let finish;
  session.walletAccount = account;
  session.isDeployed = true;
  session.blockNumber = 1;
  session.provider = {
    getNonceForAddress: jest.fn().mockResolvedValue(0),
    waitForTransaction: jest.fn(() => new Promise(() => {})),
    getTransactionReceipt: jest.fn(() => new Promise(resolve => { finish = resolve; }))
  };
  state.pendingTransactions = [{ key: 'ChangeName', vars: {}, txHash: '0xabc', timestamp: Date.now() - 60000 }];
  const { rerender } = render(tree());
  expect(session.provider.getTransactionReceipt).toHaveBeenCalledTimes(1);
  session = { ...session, blockNumber: 2 };
  rerender(tree());
  expect(session.provider.getTransactionReceipt).toHaveBeenCalledTimes(1);
  await act(async () => { finish({ execution_status: 'SUCCEEDED' }); });
  session = { ...session, blockNumber: 3 };
  rerender(tree());
  expect(session.provider.getTransactionReceipt).toHaveBeenCalledTimes(1);
});

test('reports a wallet acknowledgement timeout as unknown without recording a failed transaction or retrying', async () => {
  session.walletAccount = account;
  const error = new Error('An error occurred (UNKNOWN_ERROR)');
  error.name = 'WalletRPCError';
  error.cause = new Error('Timeout');
  executePaidTransaction.mockRejectedValue(error);
  render(tree());
  let result;
  await act(async () => { result = await chain.execute('ChangeName', {}); });
  expect(result).toEqual({ status: 'unknown' });
  expect(state.dispatchFailedTransaction).not.toHaveBeenCalled();
  expect(state.dispatchPendingTransaction).not.toHaveBeenCalled();
  expect(executePaidTransaction).toHaveBeenCalledTimes(1);
  expect(state.dispatchAlertLogged).toHaveBeenCalledWith(expect.objectContaining({
    duration: 0,
    data: expect.objectContaining({ content: expect.stringContaining('Open your wallet to check it') }),
  }));
  expect(chain.promptingTransaction).toBe(false);
});


describe('automatic sponsored account deployment', () => {
  const calls = [{ contractAddress: '0x1', entrypoint: 'transfer', calldata: [] }];
  beforeEach(() => {
    appConfig.get.mockImplementation(key => key === 'Starknet.paymasterProxy' ? 'https://paymaster.example' : undefined);
    session.chainId = 'chain-1';
    session.isDeployed = false;
    session.walletCapabilities = { requiresSponsoredTransactions: true };
    session.accountDeploymentData = { address: '0x123' };
    session.walletAccount = { ...account, executePaymasterTransaction: jest.fn()
      .mockResolvedValueOnce({ transaction_hash: '0xdeploy' })
      .mockResolvedValue({ transaction_hash: '0xinvoke' }) };
    session.provider = {
      getClassAt: jest.fn().mockRejectedValue(new Error('Contract not found')),
      waitForTransaction: jest.fn().mockResolvedValue({ execution_status: 'SUCCEEDED' })
    };
    session.upgradeInsecureSession = jest.fn().mockResolvedValue(true);
  });

  test('deploys and upgrades before gameplay without a checkout or provisioning dependency', async () => {
    render(tree());
    await act(async () => { await chain.executeCalls(calls); });
    const execute = session.walletAccount.executePaymasterTransaction;
    expect(execute.mock.calls).toEqual([
      [[], { feeMode: { mode: 'sponsored' }, deploymentData: session.accountDeploymentData }],
      [calls, { feeMode: { mode: 'sponsored' } }]
    ]);
    expect(session.upgradeInsecureSession.mock.invocationCallOrder[0]).toBeLessThan(execute.mock.invocationCallOrder[1]);
    expect(executePaidTransaction).not.toHaveBeenCalled();
  });

  test.each([{}, { usePaymaster: false }])('a funded account deploys before user-paid execution (%j)', async options => {
    api.getPaymasterEligibility.mockResolvedValue({ deployment: false, invoke: false });
    session.walletAccount.executePaymasterTransaction.mockReset();
    session.walletAccount.estimateAccountDeployFee = jest.fn().mockResolvedValue({ resourceBounds: {} });
    session.walletAccount.deployAccount = jest.fn().mockResolvedValue({ transaction_hash: '0xpaidDeploy' });
    session.provider.callContract = jest.fn().mockResolvedValue(['100', '0']);
    createUserPaidAccount.mockReturnValue(account);
    render(tree());
    let pending;
    await act(async () => { pending = chain.executeCalls(calls, options); });
    const prompt = TransactionFeePrompt.mock.calls.at(-1)[0];
    expect(prompt.type).toBe('PAID_SETUP');
    expect(session.walletAccount.deployAccount).not.toHaveBeenCalled();
    await act(async () => { prompt.onConfirm(); });
    await pending;
    expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
    expect(session.walletAccount.deployAccount).toHaveBeenCalledTimes(1);
    expect(session.provider.waitForTransaction).toHaveBeenCalledWith('0xpaidDeploy', { retryInterval: 5000 });
    expect(session.upgradeInsecureSession).toHaveBeenCalled();
    expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ account, usePaymaster: false }));
  });

  test('checkout and gameplay share an in-flight deployment', async () => {
    let confirm, notifyWaiting;
    const waiting = new Promise(resolve => { notifyWaiting = resolve; });
    session.provider.waitForTransaction.mockImplementationOnce(() => new Promise(resolve => {
      confirm = resolve;
      notifyWaiting();
    }));
    render(tree());
    await act(async () => {
      const checkout = chain.deployAccount();
      const gameplay = chain.executeCalls(calls);
      await waiting;
      confirm({ execution_status: 'SUCCEEDED' });
      await Promise.all([checkout, gameplay]);
    });
    expect(session.walletAccount.executePaymasterTransaction.mock.calls.filter(([submitted]) => submitted.length === 0)).toHaveLength(1);
  });

  test('deployment failure stops gameplay and permits retry', async () => {
    session.walletAccount.executePaymasterTransaction.mockReset()
      .mockRejectedValueOnce(new Error('RPC unavailable'))
      .mockResolvedValue({ transaction_hash: '0xretry' });
    render(tree());
    await act(async () => { await expect(chain.executeCalls(calls)).rejects.toThrow('RPC unavailable'); });
    expect(executePaidTransaction).not.toHaveBeenCalled();
    await act(async () => { await chain.executeCalls(calls); });
    expect(session.walletAccount.executePaymasterTransaction.mock.calls.map(([submitted]) => submitted)).toEqual([[], [], calls]);
  });

  test('does not continue gameplay when the session upgrade fails', async () => {
    session.upgradeInsecureSession.mockResolvedValue(false);
    render(tree());
    await act(async () => { await expect(chain.executeCalls(calls)).rejects.toThrow('Unable to upgrade account session'); });
    expect(session.walletAccount.executePaymasterTransaction).toHaveBeenCalledTimes(1);
    expect(executePaidTransaction).not.toHaveBeenCalled();
  });

  test('respects an explicit paymaster opt-out', async () => {
    session.isDeployed = true;
    session.provider.getNonceForAddress = jest.fn().mockResolvedValue(1);
    render(tree());
    await act(async () => { await chain.executeCalls(calls, { usePaymaster: false }); });
    expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
    expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ usePaymaster: false }));
  });

  test('an already deployed account goes straight to sponsored gameplay', async () => {
    session.isDeployed = true;
    session.provider.getNonceForAddress = jest.fn().mockResolvedValue(1);
    render(tree());
    await act(async () => { await chain.executeCalls(calls); });
    expect(session.walletAccount.executePaymasterTransaction).toHaveBeenCalledWith(calls, { feeMode: { mode: 'sponsored' } });
    expect(session.provider.getClassAt).not.toHaveBeenCalled();
  });
});

test('Ready session accounts retain unsigned fee estimation', async () => {
  const sessionAccount = { address: account.address };
  session.walletAccount = account;
  session.isDeployed = true;
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(0) };
  session.walletCapabilities = { supportsSessionKeys: true };
  session.getTransactionAccount.mockResolvedValue(sessionAccount);
  render(tree());
  await act(async () => {
    await chain.executeCalls([{ contractAddress: '0x1', entrypoint: 'run_system', calldata: [] }]);
  });
  expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({
    account: sessionAccount, validateAccount: false
  }));
});

test('NFT transfers call the token contract directly and register a pending transaction', async () => {
  require('@influenceth/sdk').System.getFormattedCall.mockImplementation((contractAddress, entrypoint, fields) => ({ contractAddress, entrypoint, calldata: [] }));
  session.walletAccount = account;
  render(tree());
  const vars = { tokenAddress: '0xc', tokenId: 12, from: '0x123', to: '0xb' };
  let result;
  await act(async () => { result = await chain.execute('TransferNft', vars, {}, { requireExplicitSignature: true }); });
  expect(require('@influenceth/sdk').System.getFormattedCall).toHaveBeenCalledWith('0xc', 'transfer_from', [
    { value: '0x123', type: 'felt' }, { value: '0xb', type: 'felt' }, { value: 12, type: 'u256' }
  ]);
  expect(session.getTransactionAccount).toHaveBeenCalledWith(account, [expect.objectContaining({ entrypoint: 'transfer_from' })], expect.objectContaining({ requireExplicitSignature: true }));
  expect(result).toEqual({ status: 'submitted', txHash: '0xabc' });
  expect(state.dispatchPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ key: 'TransferNft', vars, txHash: '0xabc' }));
});

test('recognizes existing starter-pack crews when applying account defaults', () => {
  useWalletCrews.mockReturnValue({ data: [{ StarterPack: { valid: true } }] });
  state.dispatchStarterPackFeeDefaults = jest.fn();
  render(tree());
  expect(state.dispatchStarterPackFeeDefaults).toHaveBeenCalledWith('0x123');
});

test('an ineligible deployed account goes directly to user-paid fees', async () => {
  appConfig.get.mockImplementation(key => key.includes('paymaster') ? 'https://paymaster.example' : undefined);
  api.getPaymasterEligibility.mockResolvedValue({ deployment: false, invoke: false });
  session.walletCapabilities = { requiresSponsoredTransactions: true };
  session.isDeployed = true;
  session.walletAccount = { ...account, executePaymasterTransaction: jest.fn() };
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(0) };
  createUserPaidAccount.mockReturnValue(account);
  state.paidFeeAcknowledgements = { '0x123': true };
  render(tree());
  await act(async () => { await chain.executeCalls([{ contractAddress: '0x1', entrypoint: 'run_system', calldata: [] }]); });
  expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
  expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ account, usePaymaster: true }));
});

test.each([true, false])('shows the sponsorship expiry notice until acknowledged (accept: %s)', async accepted => {
  appConfig.get.mockImplementation(key => key.includes('paymaster') ? 'https://paymaster.example' : undefined);
  session.walletAccount = {
    ...account,
    executePaymasterTransaction: jest.fn().mockRejectedValue(Object.assign(new Error('Sponsorship expired'), { code: 'SPONSORSHIP_NOT_ELIGIBLE' }))
  };
  const paidAccount = { address: '0x123' };
  createUserPaidAccount.mockReturnValue(paidAccount);
  session.walletCapabilities = { requiresSponsoredTransactions: true };
  session.isDeployed = true;
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(0) };
  state.gameplay.feeTokens = ['0x1', '0x2'];
  render(tree());
  const calls = [{ contractAddress: '0x1', entrypoint: 'run_system', calldata: [] }];
  let pending;
  await act(async () => { pending = chain.executeCalls(calls); });
  expect(executePaidTransaction).not.toHaveBeenCalled();
  const prompt = TransactionFeePrompt.mock.calls.at(-1)[0];
  expect(prompt.type).toBe('TRANSITION');
  const outcome = pending.then(() => ({ ok: true }), error => ({ error }));
  await act(async () => { accepted ? prompt.onConfirm() : prompt.onReject(); });
  expect(await outcome).toEqual(accepted
    ? { ok: true }
    : { error: expect.objectContaining({ suppressTransactionFailure: true }) });
  expect(state.dispatchPaidFeesAcknowledged).toHaveBeenCalledTimes(accepted ? 1 : 0);
  expect(executePaidTransaction).toHaveBeenCalledTimes(accepted ? 1 : 0);
  TransactionFeePrompt.mockClear();
  await act(async () => { pending = chain.executeCalls(calls); });
  expect(TransactionFeePrompt).toHaveBeenCalledTimes(accepted ? 0 : 1);
  if (!accepted) {
    await act(async () => { TransactionFeePrompt.mock.calls.at(-1)[0].onConfirm(); });
  }
  await pending;
  expect(state.dispatchPaidFeesAcknowledged).toHaveBeenCalledWith('0x123');
  TransactionFeePrompt.mockClear();
  await act(async () => { await chain.executeCalls(calls); });
  expect(TransactionFeePrompt).not.toHaveBeenCalled();
  expect(session.walletAccount.executePaymasterTransaction).toHaveBeenCalledTimes(1);
  expect(createUserPaidAccount).toHaveBeenCalledWith({
    account: session.walletAccount, provider: session.provider, paymasterUrl: 'https://paymaster.example'
  });
  expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({
    account: paidAccount,
    usePaymaster: true,
    feeTokens: expect.arrayContaining([
      expect.objectContaining({ name: 'USDC', enabled: true }),
      expect.objectContaining({ name: 'SWAY', enabled: true })
    ])
  }));
});


test('purchase with insufficient USDC requests funding without converting other assets', async () => {
  session.walletAccount = account;
  api.getConstants.mockResolvedValue({ ADALIAN_PURCHASE_PRICE: '5', ADALIAN_PURCHASE_TOKEN: '0x1' });
  useWalletPurchasableBalances.mockReturnValue({ data: { tokenBalances: { '0x1': 2n, eth: 999999n } } });
  render(tree());
  await act(async () => { await chain.execute('PurchaseAdalian', {}); });
  expect(chain.fundingRequirement).toBeTruthy();
  expect(api.getSwapQuote).not.toHaveBeenCalled();
  expect(executePaidTransaction).not.toHaveBeenCalled();
});

test('funded USDC purchase contains only its payment approval and game call', async () => {
  session.walletAccount = account;
  api.getConstants.mockResolvedValue({ ADALIAN_PURCHASE_PRICE: '5', ADALIAN_PURCHASE_TOKEN: '0x1' });
  useWalletPurchasableBalances.mockReturnValue({ data: { tokenBalances: { '0x1': 5n } } });
  render(tree());
  await act(async () => { await chain.execute('PurchaseAdalian', {}); });
  expect(api.getSwapQuote).not.toHaveBeenCalled();
  expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ calls: [
    expect.objectContaining({ entrypoint: 'approve' }),
    expect.objectContaining({ entrypoint: 'run_system' })
  ] }));
});


describe('reviewed swap fees', () => {
  const calls = [{ contractAddress: '0x3', entrypoint: 'swap', calldata: [] }];
  beforeEach(() => {
    session.isDeployed = true;
    session.walletAccount = { ...account, estimatePaymasterTransactionFee: jest.fn().mockResolvedValue({}) };
    session.provider = { callContract: jest.fn().mockResolvedValue(['100', '0']), getNonceForAddress: jest.fn().mockResolvedValue(0) };
    state.gameplay.feeTokens = ['0x1'];
    appConfig.get.mockImplementation(key => key.includes('paymaster') ? 'https://paymaster.example' : undefined);
    preparePaidTransactionFee.mockResolvedValue({ mode: 'default', name: 'USDC', maxFee: 10n });
    executeReviewedTransaction.mockResolvedValue({ transaction_hash: '0xabc' });
  });

  test('reserves swap principal and passes account fee preferences to fee preparation', async () => {
    render(tree());
    await act(async () => {
      await chain.prepareTransactionFee(calls, { requireExplicitSignature: true, reservedAmounts: { '0x1': 95n } });
    });
    expect(preparePaidTransactionFee).toHaveBeenCalledWith(expect.objectContaining({
      usePaymaster: true,
      feeTokens: [expect.objectContaining({ name: 'USDC', balance: 5n, enabled: true }),
        expect.objectContaining({ name: 'SWAY', balance: 100n, enabled: false })]
    }));
    expect(session.getTransactionAccount).toHaveBeenCalledWith(session.walletAccount, calls, expect.objectContaining({ requireExplicitSignature: true }));
    expect(executePaidTransaction).not.toHaveBeenCalled();
  });

  test('prepares sponsorship without submitting a transaction', async () => {
    session.walletCapabilities = { requiresSponsoredTransactions: true };
    render(tree());
    let fee;
    await act(async () => { fee = await chain.prepareTransactionFee(calls, { requireExplicitSignature: true }); });
    expect(fee).toEqual({ mode: 'sponsored', maxFee: 0n, details: { feeMode: { mode: 'sponsored' } } });
    expect(session.walletAccount.estimatePaymasterTransactionFee).toHaveBeenCalledWith(calls, fee.details);
    expect(preparePaidTransactionFee).not.toHaveBeenCalled();
    expect(executePaidTransaction).not.toHaveBeenCalled();
  });

  test('confirmation uses the reviewed fee and refreshed remaining balances', async () => {
    session.provider.callContract.mockResolvedValue(['105', '0']);
    const fee = { mode: 'default', address: '0x1', maxFee: 10n };
    render(tree());
    await act(async () => { await chain.executeCalls(calls, {
      requireExplicitSignature: true, reviewedFee: fee, reservedAmounts: { '0x1': 100n }
    }); });
    expect(executeReviewedTransaction).toHaveBeenCalledWith(expect.objectContaining({
      fee, feeTokens: expect.arrayContaining([expect.objectContaining({ name: 'USDC', balance: 5n })])
    }));
    expect(executePaidTransaction).not.toHaveBeenCalled();
  });
});


describe('user-paid Privy actions', () => {
  let paidAccount;
  const swapCalls = [{ contractAddress: '0x9', entrypoint: 'swap', calldata: [] }];
  beforeEach(() => {
    session.isDeployed = true;
    session.walletCapabilities = { requiresSponsoredTransactions: true, usesClientRawSigning: true };
    session.walletAccount = { ...account, signMessage: jest.fn().mockResolvedValue([]), executePaymasterTransaction: jest.fn(), estimatePaymasterTransactionFee: jest.fn() };
    session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(0), callContract: jest.fn().mockResolvedValue(['100', '0']) };
    session.accountDeploymentData = { address: account.address };
    paidAccount = { address: account.address };
    createUserPaidAccount.mockReturnValue(paidAccount);
    appConfig.get.mockImplementation(key => ({
      'Starknet.paymaster': 'https://public-paymaster.example',
      'Starknet.paymasterProxy': 'https://influence.example/v2/paymaster'
    }[key]));
    state.gameplay.feeTokens = ['0x1'];
  });

  test.each([false, true])('swap fee review bypasses sponsorship (deployed: %s)', async deployed => {
    session.isDeployed = deployed;
    render(tree());
    await act(async () => { await chain.prepareTransactionFee(swapCalls, {
      allowSponsorship: false, requireExplicitSignature: true, reservedAmounts: { '0x1': 90n }
    }); });
    expect(createUserPaidAccount).toHaveBeenCalledWith({ account: session.walletAccount, provider: session.provider, paymasterUrl: 'https://public-paymaster.example' });
    expect(preparePaidTransactionFee).toHaveBeenCalledWith(expect.objectContaining({
      account: paidAccount, usePaymaster: true, validateAccount: true,
      deploymentData: deployed ? undefined : session.accountDeploymentData,
      feeTokens: expect.arrayContaining([expect.objectContaining({ name: 'USDC', enabled: true, balance: 10n })])
    }));
    expect(session.walletAccount.estimatePaymasterTransactionFee).not.toHaveBeenCalled();
    expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
  });

  test('reviewed swap submission uses the public account', async () => {
    render(tree());
    const fee = { mode: 'default', address: '0x1', maxFee: 10n };
    await act(async () => { await chain.executeCalls(swapCalls, {
      allowSponsorship: false, requireExplicitSignature: true, reviewedFee: fee
    }); });
    expect(executeReviewedTransaction).toHaveBeenCalledWith(expect.objectContaining({ account: paidAccount, fee }));
    expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
  });

  test('NFT transfers enforce user-paid fees even if a caller requests sponsorship', async () => {
    require('@influenceth/sdk').System.getFormattedCall.mockImplementation((contractAddress, entrypoint) => ({ contractAddress, entrypoint, calldata: [] }));
    render(tree());
    await act(async () => { await chain.execute('TransferNft', {
      tokenAddress: '0xc', tokenId: 12, from: account.address, to: '0xb'
    }, {}, { allowSponsorship: true }); });
    expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ account: paidAccount, usePaymaster: true, validateAccount: true }));
    expect(session.getTransactionAccount).toHaveBeenCalledWith(session.walletAccount, expect.any(Array), expect.objectContaining({ allowSponsorship: false, requireExplicitSignature: true }));
    expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
    expect(TransactionFeePrompt).not.toHaveBeenCalled();
  });

  test('missing public paymaster never falls back to the sponsorship proxy', async () => {
    appConfig.get.mockImplementation(key => key === 'Starknet.paymasterProxy' ? 'https://influence.example/v2/paymaster' : undefined);
    render(tree());
    await act(async () => { await chain.executeCalls(swapCalls, { allowSponsorship: false, requireExplicitSignature: true }); });
    expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ account: paidAccount, usePaymaster: false }));
    expect(session.walletAccount.executePaymasterTransaction).not.toHaveBeenCalled();
  });
});


test('waits for handling approval and submits the quoted batch including its signed bound', async () => {
  session.walletAccount = account;
  session.isDeployed = true;
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(1) };
  const calls = [{ contractAddress: '0x1', entrypoint: 'run_system', calldata: [] }];
  const wrapped = [{ contractAddress: '0x1', entrypoint: 'run_system', calldata: ['7200'] }, ...calls];
  quoteTransactionLogistics.mockResolvedValue({ delay: 7200n, calls: wrapped });
  render(tree());
  let pending;
  await act(async () => { pending = chain.executeCalls(calls); });
  expect(executePaidTransaction).not.toHaveBeenCalled();
  const prompt = LogisticsPrompt.mock.calls.at(-1)[0];
  expect(prompt.delay).toBe(7200n);
  await act(async () => { prompt.onConfirm(); await pending; });
  expect(session.getTransactionAccount).toHaveBeenCalledWith(account, wrapped, expect.anything());
  expect(executePaidTransaction).toHaveBeenCalledWith(expect.objectContaining({ calls: wrapped }));
});

test('rejecting the handling prompt sends no transaction and no failure notification', async () => {
  session.walletAccount = account;
  session.isDeployed = true;
  session.provider = { getNonceForAddress: jest.fn().mockResolvedValue(1) };
  quoteTransactionLogistics.mockResolvedValue({ delay: 7200n, calls: [] });
  render(tree());
  let pending;
  await act(async () => {
    pending = chain.executeCalls([{ contractAddress: '0x1', entrypoint: 'run_system', calldata: [] }])
      .catch(error => error);
  });
  await act(async () => { LogisticsPrompt.mock.calls.at(-1)[0].onReject(); });
  const error = await pending;
  expect(error.suppressTransactionFailure).toBe(true);
  expect(executePaidTransaction).not.toHaveBeenCalled();
  expect(state.dispatchAlertLogged).not.toHaveBeenCalled();
});
