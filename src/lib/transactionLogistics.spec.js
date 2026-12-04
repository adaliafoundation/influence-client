/** @jest-environment node */
import { Logistics } from '@influenceth/sdk';
import { hash, RpcProvider, shortString } from 'starknet';
import { quoteTransactionLogistics } from './transactionLogistics';

const dispatcher = '0x456';
const calls = [{ contractAddress: dispatcher, entrypoint: 'run_system', calldata: ['0x1', '0x0'] }];
const event = (delay, active, order) => ({ order,
  keys: [hash.getSelectorFromName('ComponentUpdated'), shortString.encodeShortString('LogisticsApproval')],
  data: ['1', shortString.encodeShortString('Active'), '0x999', '0x123', Logistics.MAX_FINISH.toString(), String(delay), String(active)] });
let account, provider;
beforeEach(() => {
  provider = { callContract: jest.fn().mockResolvedValue(['0x1']) };
  account = { address: '0x123', simulateTransaction: jest.fn().mockResolvedValue({ simulated_transactions: [{ transaction_trace: {
    execute_invocation: { contract_address: '0x123', calls: [
      { contract_address: dispatcher, events: [event(0, 1, 0)] },
      { contract_address: dispatcher, events: [event(7200, 1, 1), event(7200, 0, 2)] }
    ] }
  } }] }) };
});

test('quotes the whole batch unsigned and signs only its exact cumulative bound', async () => {
  const result = await quoteTransactionLogistics({ account, provider, calls, dispatcher });
  expect(result.delay).toBe(7200n);
  expect(result.calls).toEqual(Logistics.getCalls({ dispatcher, calls, maxDelay: 7200n }));
  expect(account.simulateTransaction).toHaveBeenCalledWith([
    { type: 'INVOKE', payload: Logistics.getCalls({ dispatcher, calls, maxDelay: Logistics.MAX_FINISH }) }
  ], { skipValidate: true, version: '0x3' });
});

test('leaves legacy and non-game transactions untouched', async () => {
  provider.callContract.mockResolvedValue(['0x0']);
  expect(await quoteTransactionLogistics({ account, provider, calls, dispatcher })).toBeNull();
  expect(account.simulateTransaction).not.toHaveBeenCalled();
  expect(await quoteTransactionLogistics({ account, provider, calls: [{ contractAddress: '0xabc' }], dispatcher })).toBeNull();
  expect(provider.callContract).toHaveBeenCalledTimes(1);
});

test('does not silently approve failed or incomplete simulations', async () => {
  account.simulateTransaction.mockResolvedValue({ simulated_transactions: [{ transaction_trace: { execute_invocation: { revert_reason: 'inventory full' } } }] });
  await expect(quoteTransactionLogistics({ account, provider, calls, dispatcher })).rejects.toThrow('inventory full');
  account.simulateTransaction.mockResolvedValue({ simulated_transactions: [{ transaction_trace: { execute_invocation: { contract_address: dispatcher,
    events: [event(0, 1, 0)] } } }] });
  await expect(quoteTransactionLogistics({ account, provider, calls, dispatcher })).rejects.toThrow('did not complete');
});

test('ignores forged approval events emitted by another contract', async () => {
  account.simulateTransaction.mockResolvedValue({ simulated_transactions: [{ transaction_trace: { execute_invocation: { contract_address: '0xabc',
    events: [event(0, 0, 0)] } } }] });
  await expect(quoteTransactionLogistics({ account, provider, calls, dispatcher })).rejects.toThrow('did not complete');
});


test('avoids approval writes when no handling is required', async () => {
  account.simulateTransaction.mockResolvedValue({ simulated_transactions: [{ transaction_trace: { execute_invocation: { contract_address: dispatcher,
    events: [event(0, 1, 0), event(0, 0, 1)] } } }] });
  const quote = await quoteTransactionLogistics({ account, provider, calls, dispatcher });
  expect(quote).toEqual({ delay: 0n, calls });
});

test('rejects nested approval scopes instead of silently changing their bounds', async () => {
  await expect(quoteTransactionLogistics({ account, provider, dispatcher,
    calls: Logistics.getCalls({ dispatcher, calls, maxDelay: 10n }) })).rejects.toThrow('already included');
  expect(account.simulateTransaction).not.toHaveBeenCalled();
});


test('counts accumulated multi-operation handling, regardless of nested trace event order', async () => {
  const approved = event(10800, 0, 4);
  account.simulateTransaction.mockResolvedValue({ simulated_transactions: [{ transaction_trace: { execute_invocation: {
    contract_address: '0x123', calls: [
      { contract_address: dispatcher, events: [approved] },
      { contract_address: dispatcher, events: [event(0, 1, 0), event(3600, 1, 1)], calls: [
        { contract_address: dispatcher, events: [event(10800, 1, 3)] }
      ] }
    ]
  } } }] });
  const quote = await quoteTransactionLogistics({ account, provider, calls, dispatcher });
  expect(quote.delay).toBe(10800n);
  expect(quote.calls).toEqual(Logistics.getCalls({ dispatcher, calls, maxDelay: 10800n }));
});

test('does not accept another account’s approval even if its trace is otherwise valid', async () => {
  const foreign = event(7200, 0, 1);
  foreign.data[3] = '0x789';
  account.simulateTransaction.mockResolvedValue({ simulated_transactions: [{ transaction_trace: { execute_invocation: {
    contract_address: dispatcher, events: [event(0, 1, 0), foreign]
  } } }] });
  await expect(quoteTransactionLogistics({ account, provider, calls, dispatcher })).rejects.toThrow('did not complete');
});

test('reads the installed Starknet provider simulation response for a zero-handling lease', async () => {
  const rpc = new RpcProvider({ nodeUrl: 'http://localhost:5050', specVersion: '0.10.0' });
  jest.spyOn(rpc.channel, 'simulateTransaction').mockResolvedValue([{ transaction_trace: {
    execute_invocation: { contract_address: dispatcher, events: [event(0, 1, 0), event(0, 0, 1)] }
  }, fee_estimation: {
    l1_gas_consumed: '0x1', l1_gas_price: '0x1', l1_data_gas_consumed: '0x1',
    l1_data_gas_price: '0x1', l2_gas_consumed: '0x1', l2_gas_price: '0x1', overall_fee: '0x3', unit: 'FRI'
  } }]);
  account.simulateTransaction.mockImplementation(() => rpc.getSimulateTransaction([], {}));
  const quote = await quoteTransactionLogistics({ account, provider, calls, dispatcher });
  expect(quote).toEqual({ delay: 0n, calls });
});
