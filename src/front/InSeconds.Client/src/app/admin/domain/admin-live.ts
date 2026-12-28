import { ModeActivity } from './mode-activity';

/** Un morceau à regarder de près : des totaux, jamais qui. */
export interface LiveTrackCount {
  artist: string;
  title: string;
  /** Les écoutes ratées, ou les votes « moins souvent ». */
  count: number;
  /** Toutes les écoutes, ou tous les votes. */
  total: number;
}

export interface AdminLive {
  /** Le live est ouvert (`Live:Enabled`). */
  open: boolean;
  /** Les pseudos des vrais joueurs à bord en ce moment. */
  aboard: readonly string[];
  activity: ModeActivity;
  mostMissed: readonly LiveTrackCount[];
  leastLiked: readonly LiveTrackCount[];
}
