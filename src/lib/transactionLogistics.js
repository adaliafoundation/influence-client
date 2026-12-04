import { Address, Logistics } from '@influenceth/sdk';
import { hash, shortString } from 'starknet';

const felt = shortString.encodeShortString;

// Simulate the entire batch, including escrow hooks and mission calls. The chain
// supplies the exact cumulative delay; no client recipe or bonus model is needed.
export const quoteTransactionLogistics = async ({ account, provider, calls, dispatcher, escrow }) => {
  const isGameCall = calls.some(call => [dispatcher, escrow].some(address =>
    address && Address.areEqual(call.contractAddress, address)));
  if (!isGameCall) return null;
  const [enabled] = await provider.callContract({ contractAddress: dispatcher,
    entrypoint: 'constant', calldata: [felt('INVENTORY_V2_ENABLED')] });
  if (BigInt(enabled) !== 1n) return null;

  if (calls.some(call => Address.areEqual(call.contractAddress, dispatcher)
    && ['BeginLogistics', 'EndLogistics'].some(name => BigInt(call.calldata?.[0] || 0) === BigInt(felt(name))))) {
    throw new Error('Inventory handling approval is already included in this transaction.');
  }
  const wrapped = Logistics.getCalls({ dispatcher, calls, maxDelay: Logistics.MAX_FINISH });
  const { simulated_transactions: [simulation] } = await account.simulateTransaction([{ type: 'INVOKE', payload: wrapped }],
    { skipValidate: true, version: '0x3' });
  const trace = simulation?.transaction_trace?.execute_invocation;
  if (!trace || trace.revert_reason) throw new Error(trace?.revert_reason || 'Unable to quote inventory handling.');
  const events = [];
  const visit = invocation => {
    if (invocation.contract_address && Address.areEqual(invocation.contract_address, dispatcher)) {
      for (const event of invocation.events || []) {
        if (BigInt(event.keys?.[0] || 0) === BigInt(hash.getSelectorFromName('ComponentUpdated'))
          && BigInt(event.keys?.[1] || 0) === BigInt(felt('LogisticsApproval'))) events.push(event);
      }
    }
    (invocation.calls || []).forEach(visit);
  };
  visit(trace);
  events.sort((a, b) => a.order - b.order);
  const final = events.at(-1)?.data?.map(BigInt);
  if (!final || final.length !== 7 || final[0] !== 1n || final[1] !== BigInt(felt('Active'))
    || !Address.areEqual(final[3].toString(), account.address)
    || final[4] !== Logistics.MAX_FINISH || final[6] !== 0n) {
    throw new Error('Inventory handling simulation did not complete.');
  }
  // Zero-delay actions need no approval storage writes. If congestion changes,
  // record_delay rejects the missing transaction-scoped approval on chain.
  return { delay: final[5], calls: final[5] === 0n ? calls
    : Logistics.getCalls({ dispatcher, calls, maxDelay: final[5] }) };
};
