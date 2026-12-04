export const initialLobbyTutorialState = Object.freeze({ status: 'closed', role: null });

export function transitionLobbyTutorial(state, event) {
  switch (event.type) {
    case 'OPEN':
      if (state.status !== 'closed' || !event.guideEnabled || event.doNotShowAgain) {
        return { state, effect: 'none' };
      }
      return { state: { status: 'open', role: event.role }, effect: 'none' };
    case 'CONFIRM':
    case 'CLOSE': {
      if (state.status !== 'open' || !state.role) return { state, effect: 'none' };
      if (state.role === 'guest') {
        return { state: initialLobbyTutorialState, effect: 'none' };
      }
      if (state.role === 'solo') {
        return { state: initialLobbyTutorialState, effect: 'start' };
      }
      if (state.role === 'leader') {
        if (event.partnerReady) return { state: initialLobbyTutorialState, effect: 'start' };
        return { state: { status: 'warning', role: 'leader' }, effect: 'none' };
      }
      return { state, effect: 'none' };
    }
    case 'LEADER_STARTED':
      if (state.status === 'open' && state.role === 'guest') {
        return { state: initialLobbyTutorialState, effect: 'none' };
      }
      return { state, effect: 'none' };
    case 'DISMISS_WARNING':
      return state.status === 'warning'
        ? { state: initialLobbyTutorialState, effect: 'none' }
        : { state, effect: 'none' };
    default:
      return { state, effect: 'none' };
  }
}
