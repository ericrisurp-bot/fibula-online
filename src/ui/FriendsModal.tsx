import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { fibulaSupabase } from '../auth/supabase';
import { groupAndSortFriends } from '../game/friendsSort.js';
import PageFrame from './PageFrame';
import LoadingSpinner from './LoadingSpinner';
import SideNav, { type SideNavId } from './SideNav';
import { createDuoRoom, duoHeartbeat, getMyDuoRoom, joinDuoRoom, kickDuoGuest, leaveDuoRoom, listDuoInvites, setDuoReady, startDuoMatch } from './duoRooms';
import { getDuoInviteSecondsRemaining } from '../game/coop/duoInviteTimer';

type ClassId = 'guerreiro' | 'mago' | 'arqueiro' | 'druida';
type RequestStatus = 'pending' | 'accepted' | 'declined';
type FriendRequest = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: RequestStatus;
  created_at: string;
};
type FriendProfile = {
  user_id: string;
  display_name: string | null;
  avatar_character: ClassId | null;
  main_character: ClassId | null;
  age: number | null;
  sex: string | null;
};
type DuoRole = 'host' | 'guest';
type DuoStatus = 'connecting' | 'connected';
type DuoPeer = { roomId: string; matchId: string | null; friendId: string; friendName: string; avatarCharacter: ClassId; classId: ClassId; displayName: string; duoPower: number; role: DuoRole; status: DuoStatus; selfReady: boolean; peerReady: boolean; invitedAt: number; inviteSecondsRemaining: number | null };
type Props = {
  userId: string;
  myClassId: ClassId;
  myDisplayName: string;
  myDuoPower: number;
  open: boolean;
  canReceiveLobbyInvites: boolean;
  pageMode?: boolean;
  onClose: () => void;
  onOpenSidePage: (id: SideNavId) => void;
  onLobby: () => void;
  onOpenProfile: (userId: string) => void;
  onLobbyChange: (peer: DuoPeer | null, leave?: (() => void | Promise<boolean>) | null, toggleReady?: (() => void) | null, startMatch?: (() => void) | null, notifyHouseInventoryChanged?: (() => Promise<void>) | null, kickGuest?: (() => Promise<boolean>) | null) => void;
  onLobbyConnected: () => void;
  onLobbyNotice: (message: string) => void;
  onLobbyInviteNotice: (notice: { id: string; message: string; onAccept: () => void; onReject: () => void }) => void;
  onLobbyInviteDismiss: (id: string) => void;
  onHouseInventoryChanged: () => void;
};

const AVATARS = {
  guerreiro: { label: 'Guerreiro' },
  mago: { label: 'Mago' },
  arqueiro: { label: 'Arqueiro' },
  druida: { label: 'Druida' },
} as const;

export default function FriendsModal({ userId, myClassId, myDisplayName, myDuoPower, open, canReceiveLobbyInvites, pageMode = false, onClose, onOpenSidePage, onLobby, onOpenProfile, onLobbyChange, onLobbyConnected, onLobbyNotice, onLobbyInviteNotice, onLobbyInviteDismiss, onHouseInventoryChanged }: Props) {
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [profiles, setProfiles] = useState<Record<string, FriendProfile>>({});
  const [searchName, setSearchName] = useState('');
  const [searching, setSearching] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [onlineFriends, setOnlineFriends] = useState<string[]>([]);
  const [presenceReadyForKey, setPresenceReadyForKey] = useState<string | null>(null);
  const [lobbyInvite, setLobbyInvite] = useState<{ room_id: string; from: string; sender_name: string } | null>(null);
  const [activeDuo, setActiveDuo] = useState<DuoPeer | null>(null);
  const dismissedInvitesRef = useRef<Set<string>>(new Set());
  const hasRestoredDuoRef = useRef(false);
  const lobbyRef = useRef<DuoPeer | null>(null);
  const inboxChannels = useRef<Map<string, any>>(new Map());
  const [connectedInboxFriends, setConnectedInboxFriends] = useState<string[]>([]);
  const profilesRef = useRef(profiles);
  const identityRef = useRef({ myClassId, myDisplayName, myDuoPower });
  const onLobbyChangeRef = useRef(onLobbyChange);
  const onLobbyConnectedRef = useRef(onLobbyConnected);
  const onLobbyNoticeRef = useRef(onLobbyNotice);
  const onLobbyInviteNoticeRef = useRef(onLobbyInviteNotice);
  const onLobbyInviteDismissRef = useRef(onLobbyInviteDismiss);
  const publishedLobbyInviteRef = useRef<string | null>(null);
  const canReceiveLobbyInvitesRef = useRef(canReceiveLobbyInvites);
  const answeringInviteRef = useRef<string | null>(null);
  canReceiveLobbyInvitesRef.current = canReceiveLobbyInvites;
  const onHouseInventoryChangedRef = useRef(onHouseInventoryChanged);
  const friendIdsRef = useRef<string[]>([]);
  const friendListLoadSucceededRef = useRef(false);
  profilesRef.current = profiles;
  identityRef.current = { myClassId, myDisplayName, myDuoPower };
  onLobbyChangeRef.current = onLobbyChange;
  onLobbyConnectedRef.current = onLobbyConnected;
  onLobbyNoticeRef.current = onLobbyNotice;
  onLobbyInviteNoticeRef.current = onLobbyInviteNotice;
  onLobbyInviteDismissRef.current = onLobbyInviteDismiss;
  onHouseInventoryChangedRef.current = onHouseInventoryChanged;
  const notifyHouseInventoryChanged = async () => {
    const current = lobbyRef.current;
    if (!current || current.status !== 'connected' || current.matchId) {
      throw new Error('A transferência só pode ser avisada enquanto vocês estiverem no lobby.');
    }
    const channel = inboxChannels.current.get(current.friendId);
    if (!channel) throw new Error('Canal de comunicação com seu amigo indisponível.');
    const result = await channel.send({
      type: 'broadcast', event: 'duo_house_inventory_changed',
      payload: { from: userId, to: current.friendId, room_id: current.roomId },
    });
    if (result !== 'ok') throw new Error('O aviso imediato ao seu amigo não foi entregue.');
  };
  const publishLobby = () => {
    const current = lobbyRef.current;
    const next = current ? { ...current } : null;
    setActiveDuo(next);
    onLobbyChangeRef.current(next, current ? leaveLobby : null, current ? toggleReady : null, current?.role === 'host' ? startMatch : null, current ? notifyHouseInventoryChanged : null, current?.role === 'host' ? kickGuest : null);
  };
  const clearLobby = () => {
    lobbyRef.current = null;
    setActiveDuo(null);
    onLobbyChangeRef.current(null);
  };
  const validClassId = (value: unknown): ClassId =>
    value === 'guerreiro' || value === 'mago' || value === 'arqueiro' || value === 'druida' ? value : 'guerreiro';
  const ownReadyPayload = (friendId: string) => ({
    from: userId,
    to: friendId,
    classId: identityRef.current.myClassId,
    displayName: profilesRef.current[userId]?.display_name || identityRef.current.myDisplayName || 'Jogador',
    duoPower: identityRef.current.myDuoPower,
  });

  const load = useCallback(async () => {
    if (!fibulaSupabase) {
      setError('O banco de dados do Fíbula não está configurado neste ambiente.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    friendListLoadSucceededRef.current = false;
    try {
      const { data, error: requestError } = await fibulaSupabase
        .from('fibula_friend_requests')
        .select('id,sender_id,receiver_id,status,created_at')
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
        .order('created_at', { ascending: false });
      if (requestError) throw requestError;
      const rows = (data ?? []) as FriendRequest[];
      setRequests(rows);
      const ids = [...new Set([...rows.flatMap(row => [row.sender_id, row.receiver_id]), userId])];
      if (ids.length) {
        const { data: profileRows, error: profileError } = await fibulaSupabase
          .from('fibula_profiles')
          .select('user_id,display_name,avatar_character,main_character,age,sex')
          .in('user_id', ids);
        if (profileError) throw profileError;
        setProfiles(Object.fromEntries(((profileRows ?? []) as FriendProfile[]).map(profile => [profile.user_id, profile])));
      } else {
        setProfiles({});
      }
      friendListLoadSucceededRef.current = true;
    } catch (cause) {
      friendListLoadSucceededRef.current = false;
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar sua lista de amigos.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  const accepted = useMemo(() => requests.filter(row => row.status === 'accepted'), [requests]);
  const incoming = useMemo(() => requests.filter(row => row.status === 'pending' && row.receiver_id === userId), [requests, userId]);
  const outgoing = useMemo(() => requests.filter(row => row.status === 'pending' && row.sender_id === userId), [requests, userId]);
  const friendIds = useMemo(() => [...new Set(accepted.map(row => row.sender_id === userId ? row.receiver_id : row.sender_id))], [accepted, userId]);
  const friendIdsKey = friendIds.join('|');
  const presenceKey = `${userId}:${friendIdsKey}`;
  const presenceReady = presenceReadyForKey === presenceKey;

  const friendGroups = useMemo(() => groupAndSortFriends(accepted.map(request => {
    const friendId = request.sender_id === userId ? request.receiver_id : request.sender_id;
    return { request, friendId, displayName: profiles[friendId]?.display_name ?? null, online: onlineFriends.includes(friendId) };
  })), [accepted, profiles, onlineFriends, userId]);

  const notify = (message: string) => {
    onLobbyNoticeRef.current(message);
  };

  const loadPeerProfile = async (friendId: string): Promise<FriendProfile | null> => {
    const cached = profilesRef.current[friendId];
    if (cached) return cached;
    if (!fibulaSupabase) return null;
    const { data, error: profileError } = await fibulaSupabase
      .from('fibula_profiles')
      .select('user_id,display_name,avatar_character,main_character,age,sex')
      .eq('user_id', friendId)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!data) return null;
    const profile = data as FriendProfile;
    setProfiles(current => ({ ...current, [friendId]: profile }));
    profilesRef.current = { ...profilesRef.current, [friendId]: profile };
    return profile;
  };

  const inviteExpiryRefreshRef = useRef<string | null>(null);

  const refreshDuoRoom = async (restore = false) => {
    const room = await getMyDuoRoom();
    const current = lobbyRef.current;
    if (!room) {
      if (current) {
        clearLobby();
        notify(current.status === 'connecting' && current.role === 'host'
          ? 'O convite do Duo expirou ou a sala foi encerrada.'
          : current.role === 'guest'
            ? 'Você foi removido ou o grupo Duo foi encerrado.'
            : 'O Duo foi encerrado.');
      }
      return;
    }
    if (room.phase !== 'lobby' && room.phase !== 'playing') {
      clearLobby();
      notify(current?.status === 'connecting' && current.role === 'host'
        ? 'O convite do Duo expirou ou a sala foi encerrada.'
        : 'O Duo foi encerrado.');
      return;
    }
    const self = room.participants.find(participant => participant.user_id === userId);
    if (!self) {
      clearLobby();
      notify('Você foi removido do grupo Duo.');
      return;
    }
    const other = room.participants.find(participant => participant.user_id !== userId);
    const previous = lobbyRef.current;
    if (!other && previous?.roomId === room.id && previous.status === 'connected') {
      notify('Seu parceiro saiu ou foi removido do lobby Duo.');
    }
    let invitedUserId = current?.roomId === room.id ? current.friendId : null;
    let invitedAt = current?.roomId === room.id ? current.invitedAt : Date.now();
    let invitationLookupError: string | null = null;
    if (!other && self.role === 'host' && fibulaSupabase) {
      try {
        const { data: invitation, error: invitationError } = await fibulaSupabase
          .from('fibula_duo_rooms')
          .select('invited_user_id,created_at')
          .eq('id', room.id)
          .maybeSingle();
        if (invitationError) throw invitationError;
        invitedUserId = typeof invitation?.invited_user_id === 'string' ? invitation.invited_user_id : invitedUserId;
        const createdAt = typeof invitation?.created_at === 'string' ? Date.parse(invitation.created_at) : Number.NaN;
        if (Number.isFinite(createdAt)) invitedAt = createdAt;
      } catch (cause) {
        invitationLookupError = cause instanceof Error ? cause.message : 'Não foi possível consultar o convite criado.';
      }
    }
    const friendId = other?.user_id ?? invitedUserId;
    if (!friendId) {
      if (room.match_id) {
        // Never use the legacy lobby cleanup to close a coordinated match.
        clearLobby();
        notify('A partida Duo ativa foi preservada no servidor, mas não foi possível restaurar o parceiro nesta tela.');
      } else {
        let leaveError: string | null = null;
        try {
          await leaveDuoRoom(room.id);
        } catch (cause) {
          leaveError = cause instanceof Error ? cause.message : 'Falha ao encerrar a sala órfã.';
        }
        clearLobby();
        notify('A sala Duo sem convidado não pôde ser restaurada porque não foi possível recuperar o amigo convidado. ' + (leaveError ? `Falha ao encerrar: ${leaveError}` : invitationLookupError ? `Consulta do convite: ${invitationLookupError}. A sala foi encerrada para evitar ficar órfã.` : 'A sala foi encerrada para evitar ficar órfã.'));
      }
      return;
    }
    if (!room.match_id && friendListLoadSucceededRef.current && !friendIdsRef.current.includes(friendId)) {
      await leaveDuoRoom(room.id);
      clearLobby();
      notify('A sala Duo foi encerrada porque o outro participante não é mais um amigo aceito.');
      return;
    }
    const profile = await loadPeerProfile(friendId);
    const peer: DuoPeer = {
      roomId: room.id,
      matchId: room.match_id,
      friendId,
      friendName: previous?.friendId === friendId ? previous.friendName : profile?.display_name || 'Amigo',
      displayName: previous?.friendId === friendId ? previous.displayName : profile?.display_name || 'Amigo',
      avatarCharacter: previous?.friendId === friendId ? previous.avatarCharacter : validClassId(profile?.avatar_character),
      classId: previous?.friendId === friendId ? previous.classId : validClassId(profile?.avatar_character),
      duoPower: previous?.friendId === friendId ? previous.duoPower : 0,
      role: self.role,
      status: other ? 'connected' : 'connecting',
      selfReady: self.ready,
      peerReady: other?.ready ?? false,
      invitedAt: self.role === 'host' && !other ? invitedAt : previous?.invitedAt ?? Date.now(),
      inviteSecondsRemaining: self.role === 'host' && !other ? getDuoInviteSecondsRemaining(invitedAt) : null,
    };
    lobbyRef.current = peer;
    publishLobby();
    if (peer.status === 'connected' && previous?.status !== 'connected') {
      setError('');
      onLobbyConnectedRef.current();
    }
    if (restore) setNotice('');
  };

  useEffect(() => {
    const current = activeDuo;
    if (!current || current.role !== 'host' || current.status !== 'connecting') {
      inviteExpiryRefreshRef.current = null;
      return;
    }
    const updateCountdown = () => {
      const remaining = getDuoInviteSecondsRemaining(current.invitedAt);
      const latest = lobbyRef.current;
      if (latest?.roomId === current.roomId && latest.inviteSecondsRemaining !== remaining) {
        latest.inviteSecondsRemaining = remaining;
        publishLobby();
      }
      if (remaining === 0 && inviteExpiryRefreshRef.current !== current.roomId) {
        inviteExpiryRefreshRef.current = current.roomId;
        void refreshDuoRoom().catch(() => { /* A consulta seguinte mantém o estado se houver falha transitória. */ });
      }
    };
    updateCountdown();
    const interval = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(interval);
  }, [activeDuo?.roomId, activeDuo?.role, activeDuo?.status, activeDuo?.invitedAt]);

  const refreshDuoInvites = async () => {
    if (!canReceiveLobbyInvitesRef.current || lobbyRef.current) return;
    const invites = await listDuoInvites();
    if (!canReceiveLobbyInvitesRef.current || lobbyRef.current) return;
    const acceptedFriends = friendIdsRef.current;
    const invite = invites.find(item => acceptedFriends.includes(item.host_id) && !dismissedInvitesRef.current.has(item.room_id));
    if (!invite) {
      if (publishedLobbyInviteRef.current) {
        onLobbyInviteDismissRef.current('duo-lobby-invite-' + publishedLobbyInviteRef.current);
        publishedLobbyInviteRef.current = null;
        notify('Esse convite expirou. Peça para ele convidar de novo.');
      }
      setLobbyInvite(null);
      return;
    }
    const profile = await loadPeerProfile(invite.host_id);
    if (!canReceiveLobbyInvitesRef.current || lobbyRef.current || dismissedInvitesRef.current.has(invite.room_id)) return;
    const senderName = profile?.display_name || 'Seu amigo';
    const receivedInvite = { room_id: invite.room_id, from: invite.host_id, sender_name: senderName };
    setLobbyInvite(receivedInvite);
    if (publishedLobbyInviteRef.current !== invite.room_id) {
      if (publishedLobbyInviteRef.current) onLobbyInviteDismissRef.current('duo-lobby-invite-' + publishedLobbyInviteRef.current);
      publishedLobbyInviteRef.current = invite.room_id;
      const noticeId = 'duo-lobby-invite-' + invite.room_id;
      onLobbyInviteNoticeRef.current({
        id: noticeId,
        message: senderName + ' convidou você para o lobby Duo.',
        onAccept: () => { void answerLobbyInvite(true, receivedInvite); },
        onReject: () => { void answerLobbyInvite(false, receivedInvite); },
      });
    }
  };

  async function leaveLobby(): Promise<boolean> {
    const current = lobbyRef.current;
    if (!current) return true;
    try {
      await leaveDuoRoom(current.roomId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível sair da sala Duo.');
      throw cause;
    }
    clearLobby();
    setLobbyInvite(null);
    setError('');
    setNotice('');
    const channel = inboxChannels.current.get(current.friendId);
    if (channel) {
      try {
        const result = await channel.send({ type: 'broadcast', event: 'duo_left', payload: { from: userId, to: current.friendId, room_id: current.roomId } });
        if (result !== 'ok') setError('Você saiu da sala, mas o aviso ao outro jogador não foi entregue.');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Você saiu da sala, mas o aviso ao outro jogador falhou.');
      }
    }
    return true;
  }

  async function kickGuest(): Promise<boolean> {
    const current = lobbyRef.current;
    if (!current || current.role !== 'host' || current.status !== 'connected' || current.matchId) return false;
    await kickDuoGuest(current.roomId);
    const channel = inboxChannels.current.get(current.friendId);
    if (channel) {
      const result = await channel.send({ type: 'broadcast', event: 'duo_kicked', payload: { from: userId, to: current.friendId, room_id: current.roomId } });
      if (result !== 'ok') setError('O parceiro foi removido no servidor, mas o aviso imediato não foi entregue.');
    }
    clearLobby();
    notify('Parceiro removido do lobby Duo.');
    return true;
  }

  const toggleReadyInFlightRef = useRef(false);

  async function toggleReady() {
    const current = lobbyRef.current;
    if (!current || current.status !== 'connected' || current.role !== 'guest' || toggleReadyInFlightRef.current) return;
    toggleReadyInFlightRef.current = true;
    try {
      const previousReady = current.selfReady;
      const nextReady = !previousReady;
      current.selfReady = nextReady;
      publishLobby();
      try {
        await setDuoReady(current.roomId, nextReady);
        await refreshDuoRoom();
      } catch (cause) {
        if (lobbyRef.current?.roomId === current.roomId) {
          current.selfReady = previousReady;
          publishLobby();
        }
        setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar sua prontidão.');
        return;
      }
      const channel = inboxChannels.current.get(current.friendId);
      if (channel) {
        try {
          const result = await channel.send({ type: 'broadcast', event: 'duo_ready_state', payload: { from: userId, to: current.friendId, room_id: current.roomId, ready: nextReady } });
          if (result !== 'ok') setError('Prontidão salva, mas o aviso imediato ao anfitrião não foi entregue.');
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Prontidão salva, mas o aviso imediato ao anfitrião falhou.');
        }
      }
    } finally {
      toggleReadyInFlightRef.current = false;
    }
  }

  const applyPeerIdentity = (friendId: string, payload: any) => {
    const current = lobbyRef.current;
    if (!current || current.friendId !== friendId) return;
    current.classId = validClassId(payload?.classId);
    current.avatarCharacter = current.classId;
    current.displayName = typeof payload?.displayName === 'string' && payload.displayName.trim()
      ? payload.displayName.trim()
      : current.friendName;
    current.friendName = current.displayName;
    current.duoPower = Number.isSafeInteger(payload?.duoPower) && payload.duoPower >= 0 ? payload.duoPower : current.duoPower;
    publishLobby();
  };

  useEffect(() => {
    const current = lobbyRef.current;
    if (!current || current.status !== 'connected') return;
    const channel = inboxChannels.current.get(current.friendId);
    if (!channel) return;
    void channel.send({ type: 'broadcast', event: 'duo_ready_ack', payload: ownReadyPayload(current.friendId) });
  }, [myDuoPower, myClassId, myDisplayName, activeDuo?.roomId]);

  useEffect(() => {
    friendIdsRef.current = friendIds;
  }, [friendIdsKey]);

  useEffect(() => {
    if (loading || hasRestoredDuoRef.current) return;
    hasRestoredDuoRef.current = true;
    let active = true;
    const restore = async () => {
      try {
        await refreshDuoRoom(true);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível restaurar a sala Duo.');
      }
    };
    void restore();
    return () => { active = false; };
  }, [userId, loading]);

  useEffect(() => {
    if (!activeDuo?.roomId) return;
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (!active || refreshing || !lobbyRef.current) return;
      refreshing = true;
      try {
        await refreshDuoRoom();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a sala Duo.');
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    const interval = setInterval(() => { void refresh(); }, 3000);
    return () => { active = false; clearInterval(interval); };
  }, [activeDuo?.roomId]);

  useEffect(() => {
    if (!activeDuo?.roomId) return;
    let active = true;
    let sending = false;
    const heartbeat = async () => {
      if (!active || sending || !lobbyRef.current || lobbyRef.current.roomId !== activeDuo.roomId) return;
      sending = true;
      try {
        await duoHeartbeat(activeDuo.roomId);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'Não foi possível manter a sala Duo ativa.';
        if (active && message === 'Você não participa desta sala.') {
          clearLobby();
          notify('O Duo foi encerrado.');
        } else if (active) {
          setError(message);
        }
      } finally {
        sending = false;
      }
    };
    const interval = setInterval(() => { void heartbeat(); }, 15000);
    return () => { active = false; clearInterval(interval); };
  }, [activeDuo?.roomId]);

  useEffect(() => {
    if (canReceiveLobbyInvites) return;
    const inviteId = publishedLobbyInviteRef.current;
    if (inviteId) onLobbyInviteDismissRef.current('duo-lobby-invite-' + inviteId);
    publishedLobbyInviteRef.current = null;
    setLobbyInvite(null);
  }, [canReceiveLobbyInvites]);

  useEffect(() => {
    if (activeDuo?.roomId || !canReceiveLobbyInvites) return;
    let active = true;
    let loadingInvites = false;
    const refresh = async () => {
      if (!active || loadingInvites || lobbyRef.current) return;
      loadingInvites = true;
      try {
        await refreshDuoInvites();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar convites Duo.');
      } finally {
        loadingInvites = false;
      }
    };
    void refresh();
    const interval = setInterval(() => { void refresh(); }, 2000);
    return () => { active = false; clearInterval(interval); };
  }, [activeDuo?.roomId, friendIdsKey, canReceiveLobbyInvites]);

  useEffect(() => {
    const supabase = fibulaSupabase;
    let active = true;
    setPresenceReadyForKey(null);
    if (!friendIds.length || !supabase) {
      setPresenceReadyForKey(presenceKey);
      return () => { active = false; };
    }
    const channels: any[] = [];
    const syncedFriendIds = new Set<string>();
    const presenceFallback = window.setTimeout(() => {
      if (active) setPresenceReadyForKey(presenceKey);
    }, 2000);
    const start = async () => {
      await supabase.realtime.setAuth();
      if (!active) return;
      for (const friendId of friendIds) {
        // Each pair shares one private channel, so both clients publish presence
        // to the exact same topic and can see one another online.
        const pairKey = [userId, friendId].sort().join(':');
        const channel = supabase.channel(`fibula:presence:${pairKey}`, { config: { private: true, presence: { key: userId } } });
        const sync = () => {
          if (!active) return;
          const presences = Object.values(channel.presenceState()).flat() as Array<{ user_id?: string }>;
          const online = presences.some(member => member.user_id === friendId);
          setOnlineFriends(current => online ? [...new Set([...current, friendId])] : current.filter(id => id !== friendId));
          syncedFriendIds.add(friendId);
          if (syncedFriendIds.size === friendIds.length) {
            window.clearTimeout(presenceFallback);
            setPresenceReadyForKey(presenceKey);
          }
        };
        channel.on('presence', { event: 'sync' }, sync);
        channel.subscribe(status => {
          if (status === 'SUBSCRIBED') {
            void channel.track({ user_id: userId });
            sync();
          }
        });
        channels.push(channel);
      }
    };
    setOnlineFriends([]);
    void start().catch(() => setOnlineFriends([]));
    return () => {
      active = false;
      window.clearTimeout(presenceFallback);
      channels.forEach(channel => void supabase.removeChannel(channel));
    };
  }, [userId, friendIdsKey]);

  useEffect(() => {
    const supabase = fibulaSupabase;
    if (!supabase) return;
    let active = true;
    const channels = new Map<string, any>();
    const start = async () => {
      await supabase.realtime.setAuth();
      if (!active) return;
      const subscriptions = friendIds.map(friendId => new Promise<void>((resolve, reject) => {
        const pairKey = [userId, friendId].sort().join(':');
        const inbox = supabase.channel(`fibula:inbox:${pairKey}`, { config: { private: true } });
        const validPeerEvent = (payload: any) =>
          active && payload?.from === friendId && payload?.to === userId;
        inbox.on('broadcast', { event: 'lobby_invite' }, ({ payload }) => {
          if (!validPeerEvent(payload) || typeof payload?.room_id !== 'string') return;
          void refreshDuoInvites().catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível conferir o convite Duo.'));
        });
        inbox.on('broadcast', { event: 'lobby_invite_response' }, ({ payload }) => {
          if (!validPeerEvent(payload) || typeof payload?.accepted !== 'boolean') return;
          if (lobbyRef.current?.role === 'host' && lobbyRef.current.friendId === friendId) {
            void refreshDuoRoom().catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a sala Duo.'));
            if (!payload.accepted) notify('Seu convite de Duo foi recusado.');
          }
        });
        const refreshOnDuoSignal = () => {
          if (!validPeerEvent({ from: friendId, to: userId })) return;
          void refreshDuoRoom().catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a sala Duo.'));
        };
        inbox.on('broadcast', { event: 'duo_ready' }, ({ payload }) => {
          if (!validPeerEvent(payload) || lobbyRef.current?.friendId !== friendId) return;
          applyPeerIdentity(friendId, payload);
          refreshOnDuoSignal();
          void inbox.send({ type: 'broadcast', event: 'duo_ready_ack', payload: ownReadyPayload(friendId) }).catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível enviar confirmação Duo.'));
        });
        inbox.on('broadcast', { event: 'duo_ready_ack' }, ({ payload }) => {
          if (!validPeerEvent(payload) || lobbyRef.current?.friendId !== friendId) return;
          applyPeerIdentity(friendId, payload);
          refreshOnDuoSignal();
        });
        inbox.on('broadcast', { event: 'duo_ready_state' }, ({ payload }) => {
          if (!validPeerEvent(payload) || lobbyRef.current?.friendId !== friendId) return;
          refreshOnDuoSignal();
        });
        inbox.on('broadcast', { event: 'duo_match_started' }, ({ payload }) => {
          if (!validPeerEvent(payload) || payload?.room_id !== lobbyRef.current?.roomId || typeof payload?.match_id !== 'string') return;
          refreshOnDuoSignal();
        });
        inbox.on('broadcast', { event: 'duo_house_inventory_changed' }, ({ payload }) => {
          if (!validPeerEvent(payload) || payload?.room_id !== lobbyRef.current?.roomId
            || lobbyRef.current?.friendId !== friendId || lobbyRef.current?.matchId) return;
          onHouseInventoryChangedRef.current();
        });
        inbox.on('broadcast', { event: 'duo_kicked' }, ({ payload }) => {
          if (!validPeerEvent(payload) || payload?.room_id !== lobbyRef.current?.roomId || lobbyRef.current?.friendId !== friendId) return;
          clearLobby();
          notify('Você foi removido do grupo Duo pelo anfitrião.');
        });
        inbox.on('broadcast', { event: 'duo_left' }, ({ payload }) => {
          if (!validPeerEvent(payload) || lobbyRef.current?.friendId !== friendId) return;
          refreshOnDuoSignal();
        });
        channels.set(friendId, inbox);
        inboxChannels.current.set(friendId, inbox);
        let settled = false;
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          if (error) reject(error); else resolve();
        };
        inbox.subscribe((status, err) => {
          if (status === 'SUBSCRIBED') {
            if (active) setConnectedInboxFriends(current => [...new Set([...current, friendId])]);
            finish();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (active) {
              setConnectedInboxFriends(current => current.filter(id => id !== friendId));
              setError(err?.message || `Falha ao conectar o canal de convites de ${profilesRef.current[friendId]?.display_name || 'um amigo'} (${status}).`);
            }
            finish(new Error(err?.message || `Falha ao conectar canal de convites (${status}).`));
          }
        });
      }));
      const results = await Promise.allSettled(subscriptions);
      results.forEach((result, index) => {
        if (result.status === 'rejected' && active) {
          const friendId = friendIds[index];
          setConnectedInboxFriends(current => current.filter(id => id !== friendId));
        }
      });
    };
    setConnectedInboxFriends([]);
    inboxChannels.current.clear();
    void start().catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível conectar ao serviço de convites.');
    });
    return () => {
      active = false;
      inboxChannels.current.clear();
      channels.forEach(channel => void supabase.removeChannel(channel));
    };
  }, [userId, friendIdsKey]);

  const sendLobbyInvite = async (friendId: string) => {
    if (lobbyRef.current) {
      setError(lobbyRef.current.status === 'connecting' ? 'Cancele o convite atual para convidar outra pessoa.' : 'Saia do Duo atual antes de convidar outra pessoa.');
      return;
    }
    if (!fibulaSupabase || !onlineFriends.includes(friendId)) return;
    const channel = inboxChannels.current.get(friendId);
    try {
      setError('');
      const roomId = await createDuoRoom(friendId);
      const invitedAt = Date.now();
      const peer: DuoPeer = {
        roomId, matchId: null, friendId, duoPower: 0,
        friendName: profilesRef.current[friendId]?.display_name || 'Seu amigo',
        displayName: profilesRef.current[friendId]?.display_name || 'Seu amigo',
        avatarCharacter: validClassId(profilesRef.current[friendId]?.avatar_character),
        classId: validClassId(profilesRef.current[friendId]?.avatar_character),
        role: 'host', status: 'connecting', selfReady: false, peerReady: false,
        invitedAt, inviteSecondsRemaining: getDuoInviteSecondsRemaining(invitedAt),
      };
      lobbyRef.current = peer;
      publishLobby();
      notify(`Convite enviado para ${peer.friendName}. Aguardando resposta.`);
      try {
        if (!channel || !connectedInboxFriends.includes(friendId)) throw new Error('Canal de aviso indisponível.');
        const result = await channel.send({
          type: 'broadcast', event: 'lobby_invite',
          payload: {
            room_id: roomId, from: userId, to: friendId,
            sender_name: profilesRef.current[userId]?.display_name || myDisplayName || 'Seu amigo',
            target_name: peer.friendName,
          },
        });
        if (result !== 'ok') setError('O convite foi salvo no servidor, mas o aviso imediato não foi entregue. O amigo ainda poderá recebê-lo pela lista de convites.');
      } catch {
        notify('O convite foi salvo no servidor. O amigo poderá recebê-lo pela lista de convites.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível criar a sala Duo.');
    }
  };

  const answerLobbyInvite = async (accepted: boolean, inviteOverride?: { room_id: string; from: string; sender_name: string }) => {
    if (!canReceiveLobbyInvitesRef.current) return;
    if (accepted && lobbyRef.current) {
      setError('Saia do Duo atual antes de aceitar outro convite.');
      return;
    }
    const invite = inviteOverride ?? lobbyInvite;
    if (!invite) return;
    if (accepted && answeringInviteRef.current === invite.room_id) return;
    const channel = inboxChannels.current.get(invite.from);
    if (!accepted) {
      dismissedInvitesRef.current.add(invite.room_id);
      publishedLobbyInviteRef.current = null;
      onLobbyInviteDismissRef.current('duo-lobby-invite-' + invite.room_id);
      setLobbyInvite(null);
      if (channel) {
        try {
          const result = await channel.send({ type: 'broadcast', event: 'lobby_invite_response', payload: { from: userId, to: invite.from, accepted: false } });
          if (result !== 'ok') setError('Convite fechado localmente, mas o aviso de recusa não foi entregue.');
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Não foi possível avisar que o convite foi recusado.');
        }
      }
      return;
    }
    try {
      answeringInviteRef.current = invite.room_id;
      const profile = await loadPeerProfile(invite.from).catch(() => profilesRef.current[invite.from] ?? null);
      const roomId = await joinDuoRoom(invite.room_id);
      dismissedInvitesRef.current.add(invite.room_id);
      publishedLobbyInviteRef.current = null;
      onLobbyInviteDismissRef.current('duo-lobby-invite-' + invite.room_id);
      const peer: DuoPeer = {
        roomId, matchId: null, friendId: invite.from, duoPower: 0,
        friendName: profile?.display_name || invite.sender_name || 'Seu amigo',
        displayName: profile?.display_name || invite.sender_name || 'Seu amigo',
        avatarCharacter: validClassId(profile?.avatar_character),
        classId: validClassId(profile?.avatar_character),
        role: 'guest', status: 'connecting', selfReady: false, peerReady: false,
        invitedAt: Date.now(), inviteSecondsRemaining: null,
      };
      lobbyRef.current = peer;
      publishLobby();
      setLobbyInvite(null);
      if (channel) {
        try {
          const result = await channel.send({ type: 'broadcast', event: 'lobby_invite_response', payload: { from: userId, to: invite.from, accepted: true } });
          if (result !== 'ok') setError('Você entrou na sala, mas o aviso imediato ao anfitrião não foi entregue.');
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Você entrou na sala, mas o aviso imediato ao anfitrião falhou.');
        }
        try {
          const readyResult = await channel.send({ type: 'broadcast', event: 'duo_ready', payload: ownReadyPayload(invite.from) });
          if (readyResult !== 'ok') setError('Você entrou na sala, mas não foi possível enviar seu nome e classe ao anfitrião.');
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Você entrou na sala, mas não foi possível enviar seu nome e classe ao anfitrião.');
        }
      } else {
        setError('Você entrou na sala, mas o canal de aviso com o anfitrião está indisponível.');
      }
      await refreshDuoRoom();
    } catch {
      publishedLobbyInviteRef.current = null;
      dismissedInvitesRef.current.add(invite.room_id);
      onLobbyInviteDismissRef.current('duo-lobby-invite-' + invite.room_id);
      setLobbyInvite(null);
      setError('');
      notify('Esse convite expirou. Peça para ele convidar de novo.');
    } finally {
      if (answeringInviteRef.current === invite.room_id) answeringInviteRef.current = null;
    }
  };

  const startMatchInFlightRef = useRef(false);

  async function startMatch() {
    const current = lobbyRef.current;
    if (!current || current.role !== 'host' || current.status !== 'connected' || !current.peerReady || current.matchId
      || startMatchInFlightRef.current) return;
    startMatchInFlightRef.current = true;
    try {
      setError('');
      setNotice('Conferindo a sala Duo…');
      const latestRoom = await getMyDuoRoom();
      if (!latestRoom || latestRoom.id !== current.roomId || latestRoom.phase !== 'lobby') {
        await refreshDuoRoom();
        return;
      }
      const latestSelf = latestRoom.participants.find(participant => participant.user_id === userId);
      const latestPartner = latestRoom.participants.find(participant => participant.user_id !== userId);
      if (!latestSelf || latestSelf.role !== 'host') {
        await refreshDuoRoom();
        return;
      }
      if (!latestPartner || latestPartner.role !== 'guest' || latestPartner.user_id !== current.friendId
        || latestRoom.guest_id !== current.friendId || !latestPartner.ready) {
        notify('Seu parceiro não está mais pronto.');
        await refreshDuoRoom();
        return;
      }
      setNotice('Iniciando a partida Duo…');
      const matchId = await startDuoMatch(current.roomId);
      const channel = inboxChannels.current.get(current.friendId);
      if (channel) {
        const result = await channel.send({
          type: 'broadcast', event: 'duo_match_started',
          payload: { from: userId, to: current.friendId, room_id: current.roomId, match_id: matchId },
        });
        if (result !== 'ok') setError('A partida foi iniciada no servidor, mas o aviso imediato ao convidado não foi entregue.');
      }
      await refreshDuoRoom();
      notify('Partida iniciada. Preparando seu mundo…');
    } catch (cause) {
      setNotice('');
      setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar a partida Duo.');
    } finally {
      startMatchInFlightRef.current = false;
    }
  }

  const sendRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fibulaSupabase || searching) return;
    const name = searchName.trim().replace(/\s+/g, ' ');
    if (name.length < 3) {
      setError('Digite o nome completo do jogador (mínimo de 3 caracteres).');
      return;
    }
    setSearching(true);
    setError('');
    setNotice('');
    try {
      const { data: target, error: lookupError } = await fibulaSupabase
        .from('fibula_profiles')
        .select('user_id,display_name')
        .ilike('display_name', name)
        .neq('user_id', userId)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (!target) {
        setError('Não encontrei um jogador com esse nome. Confira a escrita.');
        return;
      }
      const existing = requests.find(row =>
        ((row.sender_id === userId && row.receiver_id === target.user_id)
          || (row.sender_id === target.user_id && row.receiver_id === userId))
        && (row.status === 'pending' || row.status === 'accepted'),
      );
      if (existing?.status === 'accepted') {
        setError('Vocês já são amigos.');
        return;
      }
      if (existing?.status === 'pending') {
        setError(existing.sender_id === userId ? 'O convite já foi enviado e aguarda resposta.' : 'Esse jogador já enviou um convite para você. Veja os pedidos recebidos.');
        return;
      }
      const { error: insertError } = await fibulaSupabase.from('fibula_friend_requests').insert({
        sender_id: userId,
        receiver_id: target.user_id,
        status: 'pending',
      });
      if (insertError) throw insertError;
      setSearchName('');
      setNotice(`Convite enviado para ${target.display_name}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar o convite.');
    } finally {
      setSearching(false);
    }
  };

  const answerRequest = async (request: FriendRequest, status: 'accepted' | 'declined') => {
    if (!fibulaSupabase || actingId) return;
    setActingId(request.id);
    setError('');
    setNotice('');
    try {
      const { error: updateError } = await fibulaSupabase.from('fibula_friend_requests')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', request.id)
        .eq('receiver_id', userId)
        .eq('status', 'pending');
      if (updateError) throw updateError;
      setNotice(status === 'accepted' ? 'Convite aceito. Jogador adicionado aos seus amigos.' : 'Convite recusado.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível responder ao convite.');
    } finally {
      setActingId(null);
    }
  };

  const friendCard = (request: FriendRequest, mode: 'friend' | 'incoming' | 'outgoing', showPresence = true) => {
    const otherId = request.sender_id === userId ? request.receiver_id : request.sender_id;
    const profile = profiles[otherId];
    const online = onlineFriends.includes(otherId);
    const classId = validClassId(profile?.main_character ?? profile?.avatar_character);
    return <article className={`lobby-friend-card friends-side-card friends-side-card-${mode}`} key={request.id}>
      <div className="friends-side-card-main">
        <div className="friends-side-card-top">
          <button type="button" className="friends-side-name-button" onClick={() => onOpenProfile(otherId)} aria-label={`Ver perfil de ${profile?.display_name || 'jogador'}`}>
            <strong>{profile?.display_name || 'Jogador sem nome'}</strong>
          </button>
          {mode === 'friend' && online && <div className="lobby-friend-actions friends-side-actions"><button type="button" disabled={Boolean(activeDuo)} title={activeDuo?.status === 'connecting' ? 'Cancele o convite atual para convidar outra pessoa' : undefined} onClick={() => void sendLobbyInvite(otherId)}>Convidar</button></div>}
          {mode === 'incoming' && <div className="lobby-friend-actions friends-side-actions">
            <button type="button" disabled={actingId === request.id} onClick={() => void answerRequest(request, 'accepted')}>{actingId === request.id ? <LoadingSpinner size={16} label="Aceitando convite" /> : 'Aceitar'}</button>
            <button type="button" className="secondary" disabled={actingId === request.id} onClick={() => void answerRequest(request, 'declined')}>{actingId === request.id ? <LoadingSpinner size={16} label="Recusando convite" /> : 'Recusar'}</button>
          </div>}
        </div>
        {mode === 'friend' && <div className="friends-side-card-meta">
          {/* Exibimos a classe principal atual; mostrar as duas classes depende de uma nova função no Supabase e fica para outra etapa. */}
          <span className="friends-side-class">Joga de {AVATARS[classId].label}</span>
          {showPresence && <span className={`friends-side-status ${online ? 'online' : 'offline'}`}><i aria-hidden="true" />{online ? 'Online' : 'Offline'}</span>}
        </div>}
        {mode === 'incoming' && <p className="friends-side-request-copy">Enviou um convite</p>}
        {mode === 'outgoing' && <p className="friends-side-request-copy">Convite enviado · aguardando</p>}
      </div>
    </article>;
  };

  const friendsPanel = <>
    {pageMode
      ? <div className="friends-side-count">{accepted.length} {accepted.length === 1 ? 'amigo' : 'amigos'}</div>
      : <header className="lobby-friends-header">
          <div><span>SUA COMUNIDADE</span><h2 id="lobby-friends-title">Amigos</h2></div>
          <div className="lobby-friends-count">{accepted.length} {accepted.length === 1 ? "amigo" : "amigos"}</div>
          <button type="button" className="lobby-friends-close" aria-label="Fechar amigos" onClick={onClose}>×</button>
        </header>}
    <div className="lobby-friends-content friends-side-content-body">
      <form className="lobby-friends-search friends-side-search" onSubmit={sendRequest}>
        <label htmlFor="friend-search-name">Adicionar amigo pelo nome de jogador</label>
        <div><input id="friend-search-name" value={searchName} onChange={event => setSearchName(event.target.value)} minLength={3} maxLength={20} placeholder="Digite o nome exato" />
          <button type="submit" aria-label={searching ? 'Buscando jogador' : 'Enviar pedido'} disabled={searching || searchName.trim().length < 3}>{searching ? <LoadingSpinner size={18} label="Buscando jogador" /> : 'Enviar pedido'}</button></div>
      </form>
      {error && <p className="lobby-friends-feedback error" role="alert">{error}</p>}
      {notice && <p className="lobby-friends-feedback" role="status">{notice}</p>}
      <div className="friends-side-scroll">
        {loading ? <div className="lobby-friends-empty fibula-loading-inline"><LoadingSpinner size={24} /></div> : <>
          {incoming.length > 0 && <section className="lobby-friends-section friends-side-section"><h3>Convites recebidos <span>{incoming.length}</span></h3>{incoming.map(row => friendCard(row, 'incoming'))}</section>}
          <section className="lobby-friends-section friends-side-section"><h3>Seus amigos</h3>
            {!accepted.length
              ? <div className="lobby-friends-empty" role="status"><strong>Você ainda não tem amigos</strong><p>Envie um convite usando o nome de jogador.</p></div>
              : !presenceReady
                ? friendGroups.provisional.map(entry => friendCard(entry.request, 'friend', false))
                : <>
                    {friendGroups.online.length > 0 && <section className="lobby-friends-section friends-side-section"><h3 className="friends-side-group-heading">Online <span>{friendGroups.online.length}</span></h3>{friendGroups.online.map(entry => friendCard(entry.request, 'friend'))}</section>}
                    {friendGroups.offline.length > 0 && <section className="lobby-friends-section friends-side-section"><h3 className="friends-side-group-heading">Offline <span>{friendGroups.offline.length}</span></h3>{friendGroups.offline.map(entry => friendCard(entry.request, 'friend'))}</section>}
                  </>}
          </section>
          {outgoing.length > 0 && <section className="lobby-friends-section friends-side-section"><h3>Convites enviados <span>{outgoing.length}</span></h3>{outgoing.map(row => friendCard(row, 'outgoing'))}</section>}
        </>}
      </div>
    </div>
  </>;
  return <>{open && (pageMode
    ? <PageFrame eyebrow="" title="" onBack={onLobby} hideHeader stateClassName="side-page friends-side">
        <div className="station-page-content side-page-content friends-side-content">
          <section className="side-page-panel friends-side-panel" aria-label="Amigos">{friendsPanel}</section>
        </div>
        <SideNav current="amigos" onLobby={onLobby} onOpenPage={onOpenSidePage} />
      </PageFrame>
    : <div className="lobby-friends-backdrop" onClick={onClose}>
        <section className="lobby-friends-modal" role="dialog" aria-modal="true" aria-labelledby="lobby-friends-title" onClick={event => event.stopPropagation()}>{friendsPanel}</section>
      </div>)}

  </>;
}
