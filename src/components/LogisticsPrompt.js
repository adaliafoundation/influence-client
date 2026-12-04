import GenericDialog from './GenericDialog';
import WarningAlert from './WarningAlert';
import { WarningIcon } from './Icons';
import { formatTimer } from '~/lib/utils';

const LogisticsPrompt = ({ delay, onConfirm, onReject }) => (
  <GenericDialog blocking title="Confirm inventory handling" alignActionsRight
    role="dialog" aria-modal="true" aria-label="Confirm inventory handling"
    onConfirm={onConfirm} confirmText="Continue" onReject={onReject} rejectText="Back">
    <WarningAlert severity="warning" role="alert">
      <div><WarningIcon /></div>
      <div>This action adds {formatTimer(Number(delay))} of inventory handling delays.</div>
    </WarningAlert>
    <p>This includes existing handling queues and work caused by overfilled storage across the transaction.
      Handling may delay the crew, delivery or production. Previously booked work is not refunded.</p>
    <p>If handling exceeds this approved amount, the transaction reverts. Goods and game payments
      are rolled back; network fees may still apply.</p>
  </GenericDialog>
);

export default LogisticsPrompt;
