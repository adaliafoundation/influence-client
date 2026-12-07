import { useQuery } from '@tanstack/react-query';
import { Address, Entity, Lot, Product, Prospecting } from '@influenceth/sdk';
import { appConfig } from '~/appConfig';
import { NewCoreSampleIcon } from '~/components/Icons';
import useSession from '~/hooks/useSession';
import useStore from '~/hooks/useStore';
import { prospectingOnchain, useProspecting } from '../../../prospecting/store';
import ActionButton from './ActionButton';

const isVisible = ({ asteroid, crew, lot, simulation }) => prospectingOnchain() && !!asteroid && !!crew && !!lot && !simulation;

const OngoingProspecting = ({ asteroid, lot, crew }) => {
  const { provider, chainId, accountAddress } = useSession(false);
  const dispatcher = appConfig.get('Starknet.Address.dispatcher');
  const open = useProspecting(state => state.open);
  const selectResource = useStore(state => state.dispatchResourceMapSelect);
  const toggleResourceMap = useStore(state => state.dispatchResourceMapToggle);
  const openMenu = useStore(state => state.dispatchHudMenuOpened);
  const { data: campaign } = useQuery({
    queryKey: ['originProspectingCampaign', chainId, dispatcher, lot.id, crew.id, accountAddress],
    enabled: !!(provider && accountAddress),
    queryFn: async () => {
      const game = Prospecting.Game.createClient({ provider, dispatcher });
      const id = await game.origin({ label: Entity.IDS.LOT, id: lot.id });
      return id === '0' ? null : game.campaign(id);
    },
    refetchInterval: 15000
  });
  if (!campaign || campaign.closed || Number(campaign.crew.id) !== Number(crew.id)
    || !Address.areEqual(campaign.owner, accountAddress)) return null;

  return <ActionButton
    label={`Continue ${Product.TYPES[campaign.resource].name} Prospecting`}
    labelAddendum={campaign.pending ? 'Sample in progress' : 'Campaign in progress'}
    icon={<NewCoreSampleIcon />}
    flags={{}}
    onClick={() => {
      selectResource(campaign.resource);
      toggleResourceMap(true);
      open(Number(asteroid.id), Lot.toIndex(lot.id), campaign.resource);
      openMenu('LOT_PROSPECTING');
    }} />;
};

export default { Component: OngoingProspecting, isVisible };
