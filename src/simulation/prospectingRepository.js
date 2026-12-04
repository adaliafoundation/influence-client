import { replayCampaign, scopeKey } from '../game/prospecting/campaignRecord';

// Training saves contain simulated samples only and never use the private-data store.
export function createTrainingCampaignRepository(identity, read, write) {
  const key = scopeKey(identity);
  return {
    async load() { return read()[key] || null; },
    async save(record, expectedRevision) {
      replayCampaign(record, identity);
      const records = read();
      if ((records[key]?.revision || 0) !== expectedRevision) throw new Error('The training campaign changed. Reopen it before continuing.');
      const revision = expectedRevision + 1;
      write({ ...records, [key]: { revision, record } });
      return revision;
    }
  };
}
