jest.mock('~/lib/priceUtils', () => ({ TOKEN: { SWAY: 'sway' }, TOKEN_SCALE: { sway: 1e6 } }), { virtual: true });
import { Building, Entity, Ship } from '@influenceth/sdk';
import { applyAssemblyTransaction } from './assemblyTransactions';
import { recipeInputs } from '../lib/processSources';

const yard = { id: 10, label: Entity.IDS.BUILDING };
const warehouse = { id: 11, label: Entity.IDS.BUILDING };
const shipType = Ship.IDS.LIGHT_TRANSPORT;
const requirements = Ship.getConstructionType(shipType).requirements;
const fixture = () => ({ lots: {
  1: { buildingId: 10, buildingType: Building.IDS.SHIPYARD },
  2: { buildingId: 11, buildingType: Building.IDS.WAREHOUSE, inventoryContents: { 2: { ...requirements } } },
  3: {}
} });
const vars = { dry_dock: yard, dry_dock_slot: 1, ship_type: shipType,
  caller_crew: { id: 1, label: Entity.IDS.CREW },
  sources: [{ inventory: warehouse, slot: 2, items: recipeInputs(requirements) }] };

test('ship assembly occupies its dock and creates a ship only at completion', () => {
  const started = applyAssemblyTransaction(fixture(), 'AssembleShipStart', vars, 100);
  expect(started.lots[3].shipId).toBeUndefined();
  expect(started.lots[1].assemblyJobs[1].shipType).toBe(shipType);
  expect(() => applyAssemblyTransaction(started, 'AssembleShipStart', vars, 100)).toThrow('already in use');
  const finish = { ...vars, destination: { id: 3, label: Entity.IDS.LOT } };
  expect(() => applyAssemblyTransaction(started, 'AssembleShipFinish', finish, 100)).toThrow('in progress');
  const done = applyAssemblyTransaction(started, 'AssembleShipFinish', finish, started.taskReadyAt);
  expect(done.lots[3].shipId).toBe(started.lots[1].assemblyJobs[1].outputShip.id);
  expect(done.lots[3].shipType).toBe(shipType);
  expect(done.actionItems).toEqual([]);
  expect(() => applyAssemblyTransaction(done, 'AssembleShipFinish', finish, started.taskReadyAt)).toThrow('already finished');
});

test('a blocked landing destination leaves the ready ship in its dock', () => {
  const started = applyAssemblyTransaction(fixture(), 'AssembleShipStart', vars, 100);
  started.lots[3].shipId = 99;
  expect(() => applyAssemblyTransaction(started, 'AssembleShipFinish', {
    ...vars, destination: { id: 3, label: Entity.IDS.LOT }
  }, started.taskReadyAt)).toThrow('empty training destination');
  expect(started.lots[1].assemblyJobs[1]).toBeDefined();
});
