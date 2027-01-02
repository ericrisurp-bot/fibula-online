import { useEffect, useRef, useState, type FormEvent } from 'react';
import { fibulaSupabase } from '../auth/supabase';
import { useArenaAuth } from '../auth/AuthGate';
import { CONFIG, type ClassId, type WeaponId } from '../game/config';
import { getJabuticabaMultiplier } from '../game/attributes';
import { isProficiencyKey, readLocalProficiencyProgressionBaselines, readProficiencyProgress } from '../game/proficiencyStorage';
import { getProficiencyProgression, type ProficiencyProgressionBaseline } from '../game/proficiencyLevels';
import { formatProficiencyLevel, formatProficiencyProgress } from './proficiencyDisplay';
import type { ProficiencyKey } from '../game/engine';
import { drawLadino } from '../game/ladino';
import { drawFloatingWeapon } from '../game/weapons';
import PageFrame from './PageFrame';
import BackToLobbyButton from './BackToLobbyButton';
import LoadingSpinner from './LoadingSpinner';

type PlayerProfile = {
  user_id: string;
  display_name: string | null;
  age: number | null;
  sex: 'masculino' | 'feminino' | 'outro' | null;
  main_character: ClassId | null;
  avatar_character: ClassId;
  jabuticabas_consumed: number | null;
  kills: number;
  attributes: Record<string, number>;
  attribute_gain_per_level: number;
  highest_survival_level: number;
  highest_pd: number;
  created_at: string;
};

type Props = {
  userId: string;
  isOwner: boolean;
  currentCharacter: ClassId;
  avatarCharacter: ClassId;
  onAvatarChange: (avatar: ClassId) => void;
  pageMode?: boolean;
  autoEditIncomplete?: boolean;
  onClose: () => void;
};

const CLASS_INFO: Record<ClassId, { name: string }> = {
  guerreiro: { name: 'Guerreiro' },
  mago: { name: 'Mago' },
  arqueiro: { name: 'Arqueiro' },
  druida: { name: 'Druida' },
};
const CLASS_WEAPONS: Record<ClassId, WeaponId> = {
  guerreiro: 'espada', mago: 'cajado', arqueiro: 'arco', druida: 'bastao',
};
const CLASS_IDS: ClassId[] = ['guerreiro', 'mago', 'arqueiro', 'druida'];
const PROFILE_FIELDS = 'user_id,display_name,age,sex,main_character,avatar_character,jabuticabas_consumed,kills,attributes,attribute_gain_per_level,highest_survival_level,highest_pd,created_at';

function getProfileErrorMessage(cause: unknown, action: 'carregar' | 'salvar'): string {
  if (cause && typeof cause === 'object') {
    const error = cause as { code?: unknown; message?: unknown; details?: unknown };
    const code = typeof error.code === 'string' ? error.code : '';
    const message = typeof error.message === 'string' ? error.message : '';
    const details = typeof error.details === 'string' ? error.details : '';
    if (code === 'PGRST205' || code === '42P01') return 'A estrutura do perfil não está disponível no Supabase do Fíbula.';
    if (code === '42501' || code === 'PGRST301' || code === '401') return 'O Supabase recusou o acesso. Verifique a integração Arena e as políticas RLS.';
    if (message) return [message, details].filter(Boolean).join(' — ');
  }
  return cause instanceof Error ? cause.message : `Não foi possível ${action} o perfil.`;
}


function getProficiencyErrorMessage(cause: unknown): string {
  if (cause && typeof cause === 'object') {
    const error = cause as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    const code = typeof error.code === 'string' ? error.code : '';
    const message = typeof error.message === 'string' ? error.message : '';
    const details = typeof error.details === 'string' ? error.details : '';
    const hint = typeof error.hint === 'string' ? error.hint : '';

    if (code === '42703' || code === 'PGRST204') {
      return 'A estrutura de proficiências está desatualizada no Supabase. A migration 20261122150000_extreme_proficiency_progression.sql precisa estar aplicada.';
    }
    if (code === '42P01' || code === 'PGRST205') {
      return 'A tabela de proficiências não foi encontrada no Supabase. Verifique as migrations da fundação de proficiências.';
    }
    if (code === '42501' || code === 'PGRST301' || code === '401') {
      return 'O Supabase recusou o acesso às proficiências. Verifique a sessão Arena e as políticas RLS.';
    }
    if (cause instanceof TypeError && /fetch|network/i.test(cause.message)) {
      return 'Falha de conexão ao consultar as proficiências. Verifique sua internet e tente novamente.';
    }
    if (message) {
      const diagnostic = [code, message, details, hint].filter(Boolean).join(' — ');
      return `Falha ao carregar proficiências: ${diagnostic}`;
    }
  }
  return cause instanceof Error
    ? `Falha ao carregar proficiências: ${cause.message}`
    : 'Falha inesperada ao carregar proficiências. Tente novamente.';
}


const PROFICIENCY_SECTIONS: { title: string; icon: string; items: { label: string; key: ProficiencyKey }[] }[] = [
  { title: 'Combate', icon: '⚔', items: [
    { label: 'Espada', key: 'espada' },
    { label: 'Arco', key: 'arco' },
    { label: 'Cajado', key: 'cajado' },
    { label: 'Bastão da Natureza', key: 'bastao_natureza' },
    { label: 'Golpes recebidos', key: 'golpes_recebidos' },
  ] },
  { title: 'Sobrevivência', icon: '✦', items: [
    { label: 'Machado de lenhador', key: 'machado_madeira' },
    { label: 'Picareta', key: 'picareta' },
    { label: 'Faca de esfolar', key: 'faca_esfolar' },
    { label: 'Vara de pesca', key: 'vara_pesca' },
    { label: 'Foice de mão', key: 'foice_mao' },
  ] },
  { title: 'Companheiro', icon: '♞', items: [
    { label: 'Distância da carroça', key: 'carroca_distancia' },
  ] },
];

function ProficiencyPanel({
  counts, baselines, loading, error,
}: {
  counts: Partial<Record<ProficiencyKey, number>>;
  baselines: Partial<Record<ProficiencyKey, ProficiencyProgressionBaseline>>;
  loading: boolean;
  error: string;
}) {
  return <section className="player-profile-proficiencies">
    <div className="player-proficiency-heading"><div><span>Sua jornada</span><h4>Proficiências</h4></div><small>Registro ativo</small></div>
    {loading ? <div className="player-proficiency-message fibula-loading-inline"><LoadingSpinner size={24} /></div>
      : error ? <p className="player-proficiency-message">{error}</p>
      : <div className="player-proficiency-groups">
        {PROFICIENCY_SECTIONS.map(section => <div className="player-proficiency-group" key={section.title}>
          <h5><span aria-hidden="true">{section.icon}</span>{section.title}</h5>
          {section.items.map(item => {
            const total = counts[item.key] ?? 0;
            const progression = getProficiencyProgression(item.key, total, baselines[item.key]);
            const isMaxLevel = progression.isMaxLevel || progression.requiredForNextLevel === null;
            const progressText = formatProficiencyProgress({
              progressRatio: progression.progressRatio,
              isMaxLevel,
            });
            const formattedTotal = total.toLocaleString('pt-BR');
            const progressWidth = isMaxLevel
              ? 100
              : Math.max(0, progression.progressRatio * 100);
            return <div className="player-proficiency-row" key={item.key}>
              <div className="player-proficiency-meta">
                <span>{item.label}</span>
                <strong
                  style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                  title={`Total de eventos: ${formattedTotal}`}
                  aria-label={`${item.label}: ${progressText}. Total de eventos: ${formattedTotal}`}
                >{progressText}</strong>
                <small className="player-proficiency-level">{formatProficiencyLevel(progression.level)}</small>
              </div>
              <div className="player-proficiency-xp-line">
                <div
                  className="player-proficiency-xp-track"
                  role="progressbar"
                  aria-label={`Progresso de ${item.label} no nível ${progression.level}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressWidth}
                  aria-valuetext={progressText}
                >
                  <span
                    className="player-proficiency-xp-fill"
                    style={{
                      width: `${progressWidth}%`,
                      minWidth: progressWidth > 0 ? '2px' : 0,
                    }}
                  />
                </div>
              </div>
            </div>;
          })}
        </div>)}
      </div>}
  </section>;
}

function AvatarPortrait({ classId }: { classId: ClassId }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 72;
    const height = canvas.clientHeight || 72;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height * 0.8);
    ctx.scale(Math.min(width / 44, height / 58), Math.min(width / 44, height / 58));
    drawLadino(ctx, classId, CONFIG.player.radius, { walking: false, phase: 0, breath: 0, carry: false, direction: 'front' });
    ctx.restore();
  }, [classId]);
  return <canvas ref={canvasRef} className="player-profile-avatar-option-canvas" aria-hidden="true" />;
}

export default function PlayerProfileModal({
  userId, isOwner, currentCharacter, avatarCharacter, onAvatarChange, pageMode = false, autoEditIncomplete = false, onClose,
}: Props) {
  const { session } = useArenaAuth();
  const canEdit = isOwner && session.user.sub === userId;
  const avatarCanvasRef = useRef<HTMLCanvasElement>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [selectedAvatar, setSelectedAvatar] = useState<ClassId>(avatarCharacter);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [error, setError] = useState('');
  const [proficiencyCounts, setProficiencyCounts] = useState<Partial<Record<ProficiencyKey, number>>>({});
  const [proficiencyBaselines, setProficiencyBaselines] = useState<Partial<Record<ProficiencyKey, ProficiencyProgressionBaseline>>>({});
  const [proficiencyLoading, setProficiencyLoading] = useState(false);
  const [proficiencyError, setProficiencyError] = useState('');

  useEffect(() => {
    if (canEdit) setSelectedAvatar(avatarCharacter);
  }, [avatarCharacter, canEdit]);

  useEffect(() => {
    if (!canEdit) {
      setProficiencyCounts({});
      setProficiencyBaselines({});
      setProficiencyError('');
      setProficiencyLoading(false);
      return;
    }
    const supabaseClient = fibulaSupabase;
    if (!supabaseClient) {
      setProficiencyCounts({});
      setProficiencyBaselines({});
      setProficiencyError('O banco de dados não está disponível neste ambiente.');
      setProficiencyLoading(false);
      return;
    }
    let active = true;
    const loadProficiencies = async () => {
      setProficiencyLoading(true);
      setProficiencyError('');
      try {
        const { data, error: queryError } = await supabaseClient
          .from('fibula_proficiencies')
          .select('proficiency_key,counter,progression_preserved_level,progression_baseline_counter')
          .eq('user_id', userId);
        if (queryError) throw queryError;

        const serverTotals: Partial<Record<ProficiencyKey, number>> = {};
        const serverBaselines: Partial<Record<ProficiencyKey, ProficiencyProgressionBaseline>> = {};
        for (const row of data ?? []) {
          const candidate = row as {
            proficiency_key?: unknown;
            counter?: unknown;
            progression_preserved_level?: unknown;
            progression_baseline_counter?: unknown;
          };
          const total = typeof candidate.counter === 'number'
            ? candidate.counter
            : typeof candidate.counter === 'string' ? Number(candidate.counter) : NaN;
          const preservedLevel = typeof candidate.progression_preserved_level === 'number'
            ? candidate.progression_preserved_level
            : typeof candidate.progression_preserved_level === 'string'
              ? Number(candidate.progression_preserved_level) : NaN;
          const baselineCounter = typeof candidate.progression_baseline_counter === 'number'
            ? candidate.progression_baseline_counter
            : typeof candidate.progression_baseline_counter === 'string'
              ? Number(candidate.progression_baseline_counter) : NaN;
          if (!isProficiencyKey(candidate.proficiency_key) || !Number.isSafeInteger(total) || total < 0) continue;
          serverTotals[candidate.proficiency_key] = total;
          if (Number.isSafeInteger(preservedLevel) && preservedLevel >= 0
            && Number.isSafeInteger(baselineCounter) && baselineCounter >= 0) {
            serverBaselines[candidate.proficiency_key] = { preservedLevel, baselineCounter };
          }
        }
        const progress = await readProficiencyProgress(userId, serverTotals);
        const localBaselines = await readLocalProficiencyProgressionBaselines(userId);
        for (const [key, localBaseline] of Object.entries(localBaselines) as [
          ProficiencyKey,
          ProficiencyProgressionBaseline,
        ][]) {
          const serverBaseline = serverBaselines[key];
          if (!serverBaseline || localBaseline.preservedLevel > serverBaseline.preservedLevel) {
            serverBaselines[key] = localBaseline;
          }
        }
        if (active) {
          setProficiencyCounts(progress);
          setProficiencyBaselines(serverBaselines);
        }
      } catch (cause) {
        if (active) setProficiencyError(getProficiencyErrorMessage(cause));
      } finally {
        if (active) setProficiencyLoading(false);
      }
    };
    void loadProficiencies();
    return () => { active = false; };
  }, [userId, canEdit]);



  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!fibulaSupabase) {
        setError('O banco de dados do Fíbula não está configurado neste ambiente.');
        setLoading(false);
        return;
      }
      try {
        const { data, error: queryError } = await fibulaSupabase
          .from('fibula_profiles').select(PROFILE_FIELDS).eq('user_id', userId).maybeSingle();
        if (queryError) throw queryError;
        if (!data && canEdit) {
          const { error: insertError } = await fibulaSupabase.from('fibula_profiles').upsert(
            { user_id: userId, main_character: currentCharacter },
            { onConflict: 'user_id', ignoreDuplicates: true },
          );
          if (insertError) throw insertError;
          const { data: created, error: reloadError } = await fibulaSupabase
            .from('fibula_profiles').select(PROFILE_FIELDS).eq('user_id', userId).single();
          if (reloadError) throw reloadError;
          if (active) setProfile(created as PlayerProfile);
        } else if (data && canEdit) {
          const { data: refreshed, error: refreshError } = await fibulaSupabase
            .from('fibula_profiles')
            .update({ main_character: currentCharacter, updated_at: new Date().toISOString() })
            .eq('user_id', userId).select(PROFILE_FIELDS).single();
          if (refreshError) throw refreshError;
          if (active) setProfile(refreshed as PlayerProfile);
        } else if (active) {
          setProfile(data as PlayerProfile | null);
        }
      } catch (cause) {
        if (active) setError(getProfileErrorMessage(cause, 'carregar'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [userId, canEdit, currentCharacter]);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name ?? '');
    setAge(profile.age === null ? '' : String(profile.age));
    setSex(profile.sex ?? '');
    setSelectedAvatar(profile.avatar_character ?? 'guerreiro');
  }, [profile]);

  const saveIdentity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fibulaSupabase || !canEdit || !profile) return;
    const cleanName = displayName.trim().replace(/\s+/g, ' ');
    const parsedAge = age.trim() ? Number(age) : null;
    if (profile.display_name === null && (cleanName.length < 3 || cleanName.length > 20)) {
      setError('O nome precisa ter entre 3 e 20 caracteres.');
      return;
    }
    if (profile.age === null && parsedAge === null) {
      setError('Informe sua idade para concluir o perfil.');
      return;
    }
    if (profile.age === null && parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120)) {
      setError('Informe uma idade válida entre 1 e 120 anos.');
      return;
    }
    if (profile.sex === null && !sex) {
      setError('Selecione uma opção para o campo sexo.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const changes: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (profile.display_name === null) changes.display_name = cleanName;
      if (profile.age === null) changes.age = parsedAge;
      if (profile.sex === null) changes.sex = sex || null;
      const { data, error: updateError } = await fibulaSupabase
        .from('fibula_profiles').update(changes).eq('user_id', userId).select(PROFILE_FIELDS).single();
      if (updateError) throw updateError;
      setProfile(data as PlayerProfile);
      setEditing(false);
    } catch (cause) {
      setError(getProfileErrorMessage(cause, 'salvar'));
    } finally {
      setSaving(false);
    }
  };

  const saveAvatar = async (avatar: ClassId): Promise<boolean> => {
    if (!fibulaSupabase || !canEdit || !profile || savingAvatar) return false;
    setSelectedAvatar(avatar);
    setSavingAvatar(true);
    setError('');
    try {
      const { data, error: updateError } = await fibulaSupabase
        .from('fibula_profiles').update({ avatar_character: avatar, updated_at: new Date().toISOString() })
        .eq('user_id', userId).select(PROFILE_FIELDS).single();
      if (updateError) throw updateError;
      setProfile(data as PlayerProfile);
      onAvatarChange(avatar);
      return true;
    } catch (cause) {
      setSelectedAvatar(profile.avatar_character ?? 'guerreiro');
      setError(getProfileErrorMessage(cause, 'salvar'));
      return false;
    } finally {
      setSavingAvatar(false);
    }
  };

  useEffect(() => {
    const canvas = avatarCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 76;
    const height = canvas.clientHeight || 76;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const radius = CONFIG.player.radius;
    ctx.save();
    ctx.translate(width / 2, height * 0.78);
    ctx.scale(Math.min(width / 44, height / 58), Math.min(width / 44, height / 58));
    drawLadino(ctx, selectedAvatar, radius, { walking: false, phase: 0, breath: 0, carry: false, direction: 'front' });
    drawFloatingWeapon(ctx, CLASS_WEAPONS[profile?.main_character ?? currentCharacter], radius, {
      time: 0, facingX: 1, moving: false, hasEnemies: false, hasTarget: false,
      aimAngle: -Math.PI / 2, carried: false, swingTimer: 0, swingAngle: 0,
      forceVisible: true, preferredSide: -1,
    });
    ctx.restore();
  }, [selectedAvatar, currentCharacter, profile?.main_character]);

  const createdAt = profile?.created_at ? new Date(profile.created_at) : null;
  const jabuticabasConsumed = Math.min(100, Math.max(0, Math.floor(Number(profile?.jabuticabas_consumed) || 0)));
  const identityIncomplete = !!profile && (profile.display_name === null || profile.age === null || profile.sex === null);
  const canCompleteIdentity = canEdit && identityIncomplete;
  useEffect(() => {
    if (autoEditIncomplete && identityIncomplete) setEditing(true);
  }, [autoEditIncomplete, identityIncomplete]);
  const accountDays = createdAt ? Math.max(0, Math.floor((Date.now() - createdAt.getTime()) / 86_400_000)) : 0;

  const profilePanel = <section className="player-profile-modal player-profile-page" role={pageMode ? undefined : 'dialog'} aria-modal={pageMode ? undefined : true} aria-labelledby="player-profile-title" onClick={event => event.stopPropagation()}>
      <header className="player-profile-header">
        <div><span>IDENTIDADE DO FÍBULA ONLINE</span><h2 id="player-profile-title">Perfil do jogador</h2></div>
        {!pageMode && <button type="button" className="player-profile-close" aria-label="Fechar perfil" onClick={onClose}>×</button>}
      </header>
      {loading ? <div className="player-profile-message fibula-loading-inline"><LoadingSpinner size={24} /></div> : !profile ? <p className="player-profile-message">{error || 'Este jogador ainda não criou um perfil.'}</p> : <>
        <div className="player-profile-content">
          <div className="player-profile-hero">
            <div className="player-profile-avatar-wrap">
              <button type="button" className="player-profile-avatar" disabled={!canEdit}
                aria-label={canEdit ? "Alterar foto de perfil" : "Foto de perfil"}
                title={canEdit ? "Alterar foto de perfil" : "Foto de perfil"}
                onClick={() => setAvatarPickerOpen(true)}>
                <canvas ref={avatarCanvasRef} className="player-profile-avatar-canvas" aria-hidden="true" />
                {canEdit && <span className="player-profile-avatar-edit" aria-hidden="true">✎</span>}
              </button>
            </div>
            <div><span>PERFIL DO JOGADOR</span><h3>{profile.display_name || 'Nome ainda não escolhido'}</h3><p>Nível: {jabuticabasConsumed} <span style={{ marginLeft: 8 }}>Bônus: ×{getJabuticabaMultiplier(jabuticabasConsumed).toFixed(2)} de vida por nível</span></p></div>
          </div>
          {avatarPickerOpen && canEdit && <div className="player-profile-avatar-backdrop" onClick={() => !savingAvatar && setAvatarPickerOpen(false)}>
            <section className="player-profile-avatar-dialog" role="dialog" aria-modal="true" aria-labelledby="player-profile-avatar-title" onClick={event => event.stopPropagation()}>
              <header><div><span>PERSONALIZAÇÃO</span><h3 id="player-profile-avatar-title">Escolher foto</h3></div>
                <button type="button" aria-label="Fechar seleção de avatar" disabled={savingAvatar} onClick={() => setAvatarPickerOpen(false)}>×</button>
              </header>
              <p>Escolha o personagem que vai representar seu perfil.</p>
              <div className="player-profile-avatar-options">
                {CLASS_IDS.map(classId => <button key={classId} type="button" disabled={savingAvatar} aria-pressed={selectedAvatar === classId}
                  className={`player-profile-avatar-choice${selectedAvatar === classId ? ' selected' : ''}`}
                  onClick={() => { if (selectedAvatar === classId) { setAvatarPickerOpen(false); return; } void saveAvatar(classId).then(saved => { if (saved) setAvatarPickerOpen(false); }); }}>
                  <AvatarPortrait classId={classId} />
                  <span>{CLASS_INFO[classId].name}</span>
                  {selectedAvatar === classId && <small>Atual</small>}
                </button>)}
              </div>
              {savingAvatar && <span className="player-profile-avatar-saving"><LoadingSpinner size={20} label="Salvando foto" /></span>}
              {error && <p className="player-profile-error" role="alert">{error}</p>}
            </section>
          </div>}
          {editing && canEdit ? <form className="player-profile-form" onSubmit={saveIdentity}>
            {profile.display_name === null && <label>Nome de jogador<input value={displayName} onChange={event => setDisplayName(event.target.value)} minLength={3} maxLength={20} placeholder="Escolha seu nome" required /></label>}
            {profile.age === null && <label>Idade <small>(não poderá ser alterada depois)</small><input type="number" min="1" max="120" value={age} onChange={event => setAge(event.target.value)} placeholder="Sua idade" required /></label>}
            {profile.sex === null && <label>Sexo <small>(não poderá ser alterado depois)</small><select value={sex} onChange={event => setSex(event.target.value)} required><option value="">Selecione</option><option value="masculino">Masculino</option><option value="feminino">Feminino</option><option value="outro">Outro</option></select></label>}
            <div className="player-profile-actions"><button type="button" className="secondary" onClick={() => { setEditing(false); setError(''); }}>Cancelar</button><button type="submit" aria-label={saving ? 'Salvando dados' : undefined} disabled={saving}>{saving ? <LoadingSpinner size={18} label="Salvando dados" /> : 'Salvar dados'}</button></div>
          </form> : <>
            <div className="player-profile-details">
              <div><span>IDADE</span><strong>{profile.age ? `${profile.age} anos` : 'Não informada'}</strong></div>
              <div><span>SEXO</span><strong>{profile.sex ? profile.sex.charAt(0).toUpperCase() + profile.sex.slice(1) : 'Não informado'}</strong></div>
              <div><span>CONTA NO FÍBULA DESDE</span><strong>{createdAt ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(createdAt) : '—'}</strong><small>{createdAt ? `Há ${accountDays} dias` : ''}</small></div>
              <div><span>ELIMINAÇÕES</span><strong>{profile.kills}</strong></div>
              {!CONFIG.rulesV2.enabled && <div><span>ATRIBUTOS POR NÍVEL</span><strong>{profile.attribute_gain_per_level}</strong></div>}
              <div><span>RECORDE DE SOBREVIVÊNCIA</span><strong>Nível {profile.highest_survival_level}</strong></div>
              <div><span>MAIOR PD</span><strong>{profile.highest_pd}</strong></div>
            </div>
            <section className="player-profile-attributes"><h4>Atributos do personagem</h4><div>
              {Object.entries(profile.attributes ?? {}).map(([key, value]) => <div key={key}><span>{key}</span><strong>{Number(value).toFixed(1)}</strong></div>)}
              {!Object.keys(profile.attributes ?? {}).length && <small>{CONFIG.rulesV2.enabled ? 'A vida aumenta com o nível; dano, armadura e esquiva vêm de equipamentos e refeições, enquanto o movimento é fixo.' : 'Os atributos aparecerão conforme o personagem evoluir.'}</small>}
            </div></section>
            {canEdit && <ProficiencyPanel counts={proficiencyCounts} baselines={proficiencyBaselines} loading={proficiencyLoading} error={proficiencyError} />}
            {canCompleteIdentity && <button type="button" className="player-profile-edit" onClick={() => { setEditing(true); setError(''); }}>{profile.display_name ? 'Completar dados do perfil' : 'Criar meu perfil'}</button>}
          </>}
          {error && <p className="player-profile-error" role="alert">{error}</p>}
        </div>
      </>}
      <footer className="player-profile-footer"><span>Nome, idade e sexo ficam bloqueados depois de definidos. O avatar pode ser trocado quando quiser.</span></footer>
    </section>;
  const sideProfilePanel = <section className="side-page-panel player-profile-panel">
    {loading ? <div className="player-profile-side-message fibula-loading-inline"><LoadingSpinner size={24} /></div> : !profile ? <p className="player-profile-side-message">{error || 'Este jogador ainda não criou um perfil.'}</p> : <>
      <div className="player-profile-side-content">
        <div className="player-profile-side-hero">
          <div className="player-profile-side-avatar-wrap">
            <button type="button" className="player-profile-avatar" disabled={!canEdit}
              aria-label={canEdit ? "Alterar foto de perfil" : "Foto de perfil"}
              title={canEdit ? "Alterar foto de perfil" : "Foto de perfil"}
              onClick={() => setAvatarPickerOpen(true)}>
              <canvas ref={avatarCanvasRef} className="player-profile-avatar-canvas" aria-hidden="true" />
              {canEdit && <span className="player-profile-avatar-edit" aria-hidden="true">✎</span>}
            </button>
          </div>
          <div className="player-profile-side-identity">
            <h2>{profile.display_name || 'Nome ainda não escolhido'}</h2>
            <p>Conta no Fíbula desde {createdAt ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(createdAt) : '—'} · há {accountDays.toLocaleString('pt-BR')} dias</p>
            {canEdit && <div className="player-profile-side-personal">
              <span><b>IDADE</b>{profile.age ? `${profile.age} anos` : 'Não informada'}</span>
              <span><b>SEXO</b>{profile.sex ? profile.sex.charAt(0).toUpperCase() + profile.sex.slice(1) : 'Não informado'}</span>
            </div>}
          </div>
        </div>
        <div className="player-profile-side-stats">
          <article><span>MAIOR PD</span><strong>{profile.highest_pd.toLocaleString('pt-BR')}</strong></article>
          <article><span>RECORDE DE DIAS</span><strong>{profile.highest_survival_level.toLocaleString('pt-BR')}</strong></article>
          <article><span>ABATES</span><strong>{profile.kills.toLocaleString('pt-BR')}</strong></article>
          <article className="player-profile-side-level"><span>NÍVEL</span><strong>{jabuticabasConsumed}</strong><small>×{getJabuticabaMultiplier(jabuticabasConsumed).toFixed(2)} de vida por nível</small></article>
        </div>
        {canEdit && <ProficiencyPanel counts={proficiencyCounts} baselines={proficiencyBaselines} loading={proficiencyLoading} error={proficiencyError} />}
        {avatarPickerOpen && canEdit && <div className="player-profile-avatar-backdrop player-profile-side-avatar-backdrop" onClick={() => !savingAvatar && setAvatarPickerOpen(false)}>
          <section className="player-profile-avatar-dialog player-profile-side-avatar-dialog" role="dialog" aria-modal="true" aria-labelledby="player-profile-avatar-title" onClick={event => event.stopPropagation()}>
            <header><div><span>PERSONALIZAÇÃO</span><h3 id="player-profile-avatar-title">Escolher foto</h3></div>
              <button type="button" aria-label="Fechar seleção de avatar" disabled={savingAvatar} onClick={() => setAvatarPickerOpen(false)}>×</button>
            </header>
            <p>Escolha o personagem que vai representar seu perfil.</p>
            <div className="player-profile-avatar-options">
              {CLASS_IDS.map(classId => <button key={classId} type="button" disabled={savingAvatar} aria-pressed={selectedAvatar === classId}
                className={`player-profile-avatar-choice${selectedAvatar === classId ? ' selected' : ''} class-${classId}`}
                onClick={() => { if (selectedAvatar === classId) { setAvatarPickerOpen(false); return; } void saveAvatar(classId).then(saved => { if (saved) setAvatarPickerOpen(false); }); }}>
                <AvatarPortrait classId={classId} />
                <span>{CLASS_INFO[classId].name}</span>
                {selectedAvatar === classId && <small>Atual</small>}
              </button>)}
            </div>
            {savingAvatar && <span className="player-profile-avatar-saving"><LoadingSpinner size={20} label="Salvando foto" /></span>}
            {error && <p className="player-profile-error" role="alert">{error}</p>}
          </section>
        </div>}
        {editing && canEdit ? <form className="player-profile-form player-profile-side-form" onSubmit={saveIdentity}>
          {profile.display_name === null && <label>Nome de jogador<input value={displayName} onChange={event => setDisplayName(event.target.value)} minLength={3} maxLength={20} placeholder="Escolha seu nome" required /></label>}
          {profile.age === null && <label>Idade <small>(não poderá ser alterada depois)</small><input type="number" min="1" max="120" value={age} onChange={event => setAge(event.target.value)} placeholder="Sua idade" required /></label>}
          {profile.sex === null && <label>Sexo <small>(não poderá ser alterado depois)</small><select value={sex} onChange={event => setSex(event.target.value)} required><option value="">Selecione</option><option value="masculino">Masculino</option><option value="feminino">Feminino</option><option value="outro">Outro</option></select></label>}
          <div className="player-profile-actions"><button type="button" className="secondary" onClick={() => { setEditing(false); setError(''); }}>Cancelar</button><button type="submit" aria-label={saving ? 'Salvando dados' : undefined} disabled={saving}>{saving ? <LoadingSpinner size={18} label="Salvando dados" /> : 'Salvar dados'}</button></div>
        </form> : canCompleteIdentity && <button type="button" className="player-profile-edit player-profile-side-edit" onClick={() => { setEditing(true); setError(''); }}>{profile.display_name ? 'Completar dados do perfil' : 'Criar meu perfil'}</button>}
        {error && <p className="player-profile-error" role="alert">{error}</p>}
      </div>
      {canEdit && <footer className="player-profile-side-footer">Nome, idade e sexo ficam bloqueados depois de definidos. O avatar pode ser trocado quando quiser.</footer>}
    </>}
  </section>;
  return pageMode
    ? <PageFrame eyebrow="" title="" onBack={onClose} hideHeader stateClassName="side-page player-profile-side">
        <div className="station-page-content side-page-content player-profile-page-content">
          {sideProfilePanel}
        </div>
        <BackToLobbyButton onClick={onClose} />
      </PageFrame>
    : <div className="player-profile-backdrop" onClick={onClose}>{profilePanel}</div>;
}
