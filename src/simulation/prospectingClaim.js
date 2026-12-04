import { Building, Claim, Lot } from '@influenceth/sdk';
import { getLocalClaim } from '../game/prospecting/mining';
import { campaignRecord } from '../game/prospecting/campaignRecord';
import SIMULATION_CONFIG from './simulationConfig';

export function trainingClaimUpdate(simulation, campaign) {
  const claim = getLocalClaim(campaignRecord(campaign));
  if (!claim) throw new Error('Select a claim first.');
  const lotId = Lot.toId(campaign.asteroidId, claim.lotIndex);
  const lot = simulation.lots?.[lotId];
  if (lot?.buildingType !== Building.IDS.EXTRACTOR) throw new Error("Choose a claim on your extractor's lot for this lesson.");
  const components = Claim.getComponents({ quantity: Number(claim.initialYield), resource: claim.resource,
    rateBps: claim.rateBps, referenceAbundancePpm: claim.referenceAbundancePpm, campaignId: 1 });
  return { lotId, update: {
    depositId: SIMULATION_CONFIG.depositId, depositResource: claim.resource,
    depositYield: components.Deposit.initialYield, depositYieldRemaining: components.Deposit.remainingYield,
    prospectingClaim: components.Claim, prospectingContext: campaign.context
  } };
}
