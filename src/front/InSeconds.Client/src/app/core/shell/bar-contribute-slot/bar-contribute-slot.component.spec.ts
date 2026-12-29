import { describePermissionSlot } from '../../testing/describe-permission-slot';
import { BAR_CONTRIBUTE } from './bar-contribute-slot';
import { BarContributeSlotComponent } from './bar-contribute-slot.component';

describePermissionSlot(BarContributeSlotComponent, BAR_CONTRIBUTE, 'catalogue.contribute', 'players.tester');
