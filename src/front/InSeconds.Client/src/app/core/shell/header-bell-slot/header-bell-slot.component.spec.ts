import { describeHeaderSlot } from '../../testing/describe-header-slot';
import { HEADER_BELL } from './header-bell-slot';
import { HeaderBellSlotComponent } from './header-bell-slot.component';

describeHeaderSlot(HeaderBellSlotComponent, HEADER_BELL, 'playlists.access', 'catalogue.contribute');
