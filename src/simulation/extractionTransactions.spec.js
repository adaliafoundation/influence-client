import { Asteroid, Building, Claim, Entity, Lot } from '@influenceth/sdk';
import { applyExtractionTransaction } from './extractionTransactions';

const extractor = { label: Entity.IDS.BUILDING, id: 10 };
const warehouse = { label: Entity.IDS.BUILDING, id: 11 };
const deposit = { label: Entity.IDS.DEPOSIT, id: 12 };
const lotId = Lot.toId(1, 1602265);
const asteroid = { id: 1, Celestial: { abundances: '50' } };
const vars = { extractor, extractor_slot: 1, deposit, yield: 10, destination: warehouse,
  destination_slot: 2, caller_crew: { label: Entity.IDS.CREW, id: 1 } };
const fixture = () => ({ lots: {
  [lotId]: { buildingId: 10, buildingType: Building.IDS.EXTRACTOR, depositId: 12, depositResource: 1,
    depositYield: 100, depositYieldRemaining: 100,
    prospectingClaim: Claim.getComponents({ quantity: 100, resource: 1, rateBps: 9000, referenceAbundancePpm: 100000, campaignId: 1 }).Claim },
  [Lot.toId(1, 1602263)]: { buildingId: 11, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: {} } }
} });

test('a claim reserves its yield at start and delivers only after completion', () => {
  jest.spyOn(Asteroid.Entity, 'getAbundanceAtLot').mockReturnValue(0.1);
  const initial = fixture();
  const started = applyExtractionTransaction(initial, 'FlexibleExtractResourceStart', vars, 100, { asteroid });
  expect(started.lots[lotId].depositYieldRemaining).toBe(90);
  expect(initial.lots[lotId].depositYieldRemaining).toBe(100);
  expect(Object.values(started.lots).find(lot => lot.buildingId === 11).inventoryContents[2]).toEqual({});
  expect(() => applyExtractionTransaction(started, 'ExtractResourceFinish', vars, 100)).toThrow('in progress');
  const done = applyExtractionTransaction(started, 'ExtractResourceFinish', vars, started.taskReadyAt);
  expect(Object.values(done.lots).find(lot => lot.buildingId === 11).inventoryContents[2][1]).toBe(10);
  expect(done.actionItems).toEqual([]);
  expect(() => applyExtractionTransaction(done, 'ExtractResourceFinish', vars, started.taskReadyAt)).toThrow('already finished');
  jest.restoreAllMocks();
});

test('invalid claim amounts do not change training state', () => {
  const initial = fixture();
  expect(() => applyExtractionTransaction(initial, 'FlexibleExtractResourceStart', { ...vars, yield: 101 }, 100)).toThrow('cannot supply');
  expect(initial.lots[lotId].depositYieldRemaining).toBe(100);
});
