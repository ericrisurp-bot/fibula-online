export type ProfileSwitcherAvailability = {
  duoRoomActive: boolean;
  matchActive: boolean;
  operationBusy: boolean;
};

/** Returns a block reason only for a real match/room or an in-flight profile operation. */
export function getProfileSwitcherBlockedReason(state: ProfileSwitcherAvailability): string | null {
  if (state.duoRoomActive) return 'Troca de perfil indisponível enquanto você estiver em uma sala Duo.';
  if (state.matchActive) return 'Troca de perfil indisponível durante uma partida.';
  if (state.operationBusy) return 'Troca de perfil em andamento.';
  return null;
}
