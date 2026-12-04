import { applyDeliveryTransaction, deliveryTransactionKeys } from './deliveryTransactions';
import { applyModuleTransaction, moduleTransactionKeys } from './moduleTransactions';
import { applyProductionTransaction, productionTransactionKeys } from './productionTransactions';
import { applyExtractionTransaction, extractionTransactionKeys } from './extractionTransactions';
import { applyAssemblyTransaction, assemblyTransactionKeys } from './assemblyTransactions';

const handlers = Object.fromEntries([
  [moduleTransactionKeys, applyModuleTransaction], [deliveryTransactionKeys, applyDeliveryTransaction], [productionTransactionKeys, applyProductionTransaction],
  [extractionTransactionKeys, applyExtractionTransaction], [assemblyTransactionKeys, applyAssemblyTransaction]
].flatMap(([keys, handler]) => keys.map(key => [key, handler])));
export const trainingTransactionKeys = [...Object.keys(handlers), 'FinishAllReady'];

export function applyTrainingTransaction(simulation, key, vars, now, options) {
  const calls = key === 'FinishAllReady' ? vars.finishCalls : [{ key, vars }];
  return calls.reduce((state, call) => {
    const handler = handlers[call.key];
    if (!handler) throw new Error('This action is not available in this training workflow.');
    return handler(state, call.key, call.vars, now, options);
  }, simulation);
}
