import { ActionAuthorizationProvider } from './ActionAuthorizationContext';
import AssembleShip from './AssembleShip';
import ClaimArrivalReward from './ClaimArrivalReward';
import ClaimPrepareReward from './ClaimPrepareReward';
import Construct from './Construct';
import ControlAsteroid from './ControlAsteroid';
import ControlShip from './ControlShip';
import CoreSample from './CoreSample';
import OngoingProspecting from './OngoingProspecting';
import Deconstruct from './Deconstruct';
import EjectCrew from './EjectCrew';
import EjectGuestCrew from './EjectGuestCrew';
import EjectShip from './EjectShip';
import EmergencyModeCollect from './EmergencyModeCollect';
import EmergencyModeToggle from './EmergencyModeToggle';
import EndAgreement from './EndAgreement';
import ExtendAgreement from './ExtendAgreement';
import Extract from './Extract';
import FormAgreement from './FormAgreement';
import FormLotLeaseAgreement from './FormLotLeaseAgreement';
import JettisonCargo from './JettisonCargo';
import LandShip from './LandShip';
import LaunchShip from './LaunchShip';
import ManageLotLeaseAuction from './ManageLotLeaseAuction';
import MultiBuy from './MultiBuy';
import MultiSell from './MultiSell';
import PlanBuilding from './PlanBuilding';
import Processors from './Processors';
import PurchaseAsteroid from './PurchaseAsteroid';
import PurchaseEntity from './PurchaseEntity';
import RecruitCrewmate from './RecruitCrewmate';
import RepoBuilding from './RepoBuilding';
import ScanAsteroid from './ScanAsteroid';
import SelectTravelDestination from './SelectTravelDestination';
import SetCourse from './SetCourse';
import StationCrew from './StationCrew';
import SurfaceTransferIncoming from './SurfaceTransferIncoming';
import SurfaceTransferOutgoing from './SurfaceTransferOutgoing';
import TransferAgreement from './TransferAgreement';
import UnplanBuilding from './UnplanBuilding';
import ViewAgreements from './ViewAgreements';

const ActionsButtons = {
  AssembleShip,
  ClaimArrivalReward,
  ClaimPrepareReward,
  Construct,
  ControlAsteroid,
  ControlShip,
  CoreSample,
  OngoingProspecting,
  Deconstruct,
  EmergencyModeCollect,
  EmergencyModeToggle,
  EjectCrew,
  EjectGuestCrew,
  EjectShip,
  EndAgreement,
  ExtendAgreement,
  Extract,
  FormAgreement,
  FormLotLeaseAgreement,
  JettisonCargo,
  LandShip,
  LaunchShip,
  ManageLotLeaseAuction,
  MultiBuy,
  MultiSell,
  PlanBuilding,
  Processors,
  PurchaseAsteroid,
  PurchaseEntity,
  RecruitCrewmate,
  RepoBuilding,
  ScanAsteroid,
  SelectTravelDestination,
  SetCourse,
  StationCrew,
  SurfaceTransferIncoming,
  SurfaceTransferOutgoing,
  TransferAgreement,
  UnplanBuilding,
  ViewAgreements,
};

// Every HUD action shares the same click-time refresh; dialogs keep submission checks.
const guardedButtons = Object.fromEntries(Object.entries(ActionsButtons).map(([key, definition]) => {
  const Component = definition.Component || definition;
  const GuardedAction = props => <ActionAuthorizationProvider {...props}><Component {...props} /></ActionAuthorizationProvider>;
  return [key, { ...definition, Component: GuardedAction }];
}));

export default guardedButtons;
