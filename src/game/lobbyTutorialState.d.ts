export type LobbyTutorialRole = 'solo' | 'guest' | 'leader';
export type LobbyTutorialState =
  | { status: 'closed'; role: null }
  | { status: 'open'; role: LobbyTutorialRole }
  | { status: 'warning'; role: 'leader' };
export const initialLobbyTutorialState: LobbyTutorialState;
export function transitionLobbyTutorial(
  state: LobbyTutorialState,
  event:
    | { type: 'OPEN'; role: LobbyTutorialRole; guideEnabled: boolean; doNotShowAgain: boolean }
    | { type: 'CONFIRM' | 'CLOSE'; partnerReady: boolean }
    | { type: 'LEADER_STARTED' }
    | { type: 'DISMISS_WARNING' },
): { state: LobbyTutorialState; effect: 'none' | 'start' };
