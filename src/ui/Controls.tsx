import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { CAMP_CHEST_WOOD, CART_REPAIR_WOOD, CLASSES, type ClassId } from '../game/config';
import { shouldStartClassSwipePointer, shouldStartMovementPointer } from '../game/aimAssist';
import type { GamepadNavigationDirection } from '../game/gamepadInput';
import { GAMEPAD_BUTTON_DPAD_DOWN, GAMEPAD_BUTTON_DPAD_LEFT, GAMEPAD_BUTTON_DPAD_RIGHT, GAMEPAD_BUTTON_DPAD_UP, GAMEPAD_BUTTON_RIGHT_BUMPER, GAMEPAD_BUTTON_RIGHT_TRIGGER, GAMEPAD_BUTTON_BACK, isGamepadButtonPressed, normalizeGamepadAxis, normalizeGamepadMovement } from '../game/gamepadInput';
import { getGameZoomLevels } from '../game/devicePreferences';

type Props = {
  onGamepadConnectionChange: (connected: boolean) => void;
  onInventoryToggle: () => void;
  onInventoryNavigate: (direction: GamepadNavigationDirection) => void;
  onInventoryConfirm: () => boolean;
  onInventoryDiscard: () => void;
  onCartToggle: () => void;
  onExitRequest: () => void;
  exitConfirmationOpen: boolean;
  onExitNavigate: (direction: 'left' | 'right') => void;
  onExitConfirm: () => void;
  pauseOpen: boolean;
  pauseAvailable: boolean;
  onPauseRequest: () => void;
  onPauseNavigate: (direction: 'left' | 'right') => void;
  onPauseConfirm: () => void;
  onWheelAimStart: () => void;
  onWheelAimChange: (x: number, y: number) => void;
  onWheelAimEnd: (x: number, y: number) => void;
  onWheelAimCancel: () => void;
  cartActionVisible: boolean;
  cartAutomationBuilding: 'refinery' | 'tecelaria' | 'campfire' | null;
  cartAutomationRunning: boolean;
  cartNeedsCall: boolean;
  cartFollowing: boolean;
  cartMoving: boolean;
  storeToCartVisible: boolean;
  storeToCartDisabled: boolean;
  onStoreToCart: () => void;
  storeToHouseVisible: boolean;
  storeToHouseDisabled: boolean;
  onStoreToHouse: () => void;
  buildCartVisible: boolean;
  onBuildCart: () => void;
  campMenuVisible: boolean;
  campMenuActionLabel?: string;
  onOpenCampMenu: () => void;
  flagWheelOpen: boolean;
  flagWheelPointerId: number | null;
  onLongPress: (clientX: number, clientY: number, pointerId: number) => void;
  onFlagTap: (clientX: number, clientY: number) => boolean;
  onWheelMove: (clientX: number, clientY: number, pointerId: number) => void;
  onWheelEnd: (clientX: number, clientY: number, pointerId: number) => void;
  onMovementStart: () => void;
  onMove: (x: number, y: number) => void;
  onAimChange: (x: number, y: number) => void;
  onAimClear: () => void;
  onRange: () => void;
  adventurerGuideEnabled: boolean;
  onGuideToggle: () => void;
  adventurerGuideObjectives: { cartFound: boolean; woodCollected: boolean; woodRemaining: number; cartRepaired: boolean; mission2WoodCollected: boolean; mission2WoodRemaining: number; mission2StoneCollected: boolean; mission2StoneRemaining: number; mission2CottonCollected: boolean; mission2CottonRemaining: number; campfireBuilt: boolean; lakeFound: boolean; fishingRodAvailable: boolean; mission4WoodCollected: boolean; mission4WoodRemaining: number; campfireReached: boolean; chestBuilt: boolean; itemStored: boolean; refineryWoodRemaining: number; refineryStoneRemaining: number; refineryBuilt: boolean; stoneRefined: boolean; nightSurvived: boolean; mission7WoodCollected: boolean; mission7WoodRemaining: number; mission7CottonCollected: boolean; mission7CottonRemaining: number; mission7StoneCollected: boolean; mission7StoneRemaining: number; tecelariaBuilt: boolean; cottonRefined: boolean; wolvesKilled: number; chickensKilled: number; leatherRefined: boolean; survivedNights: number };
  gameZoom: number;
  onZoom: (delta: number) => void;
  onClass: (id: ClassId) => void;
  classId: ClassId;
  availableClassIds: ClassId[];
  showRange: boolean;
  weaponLabel: string;
  inventoryPanelOpen: boolean;
  audioVolume: number;
  onAudioVolumeChange: (volume: number) => void;
  interfaceScale: 70 | 100 | 130;
  onInterfaceScaleChange: (scale: 70 | 100 | 130) => void;
  landscapeMode: boolean;
  aimEnabled: boolean;
  onToggleLandscape: () => void;
  nightLayerEnabledRef: { current: boolean };
};

// O aro visual tem raio aproximado de 52px (47px na regra responsiva de 94px).
// STICK_RADIUS limita o centro da bolinha a 42px; a diferença é uma folga visual intencional.
const STICK_RADIUS = 42;

const getControlsMetrics = (element: HTMLDivElement) => {
  const rect = element.getBoundingClientRect();
  // Converte deltas em pixels do cliente para pixels CSS locais, compensando scale()
  // aplicado ao wrapper ou a ancestrais. Atualmente não há zoom/transform nesses elementos.
  const scaleX = rect.width / (element.offsetWidth || rect.width || 1);
  const scaleY = rect.height / (element.offsetHeight || rect.height || 1);
  return { rect, scaleX: scaleX || 1, scaleY: scaleY || 1 };
};

export default function Controls({ onGamepadConnectionChange, gameZoom, onInventoryToggle, onInventoryNavigate, onInventoryConfirm, onInventoryDiscard, onCartToggle, onExitRequest, exitConfirmationOpen, onExitNavigate, onExitConfirm, pauseOpen, pauseAvailable, onPauseRequest, onPauseNavigate, onPauseConfirm, onWheelAimStart, onWheelAimChange, onWheelAimEnd, onWheelAimCancel, cartActionVisible, cartAutomationBuilding, cartAutomationRunning, cartNeedsCall, cartFollowing, cartMoving, storeToCartVisible, storeToCartDisabled, onStoreToCart, storeToHouseVisible, storeToHouseDisabled, onStoreToHouse, buildCartVisible, onBuildCart, campMenuVisible, campMenuActionLabel, onOpenCampMenu, flagWheelOpen, flagWheelPointerId, onLongPress, onFlagTap, onWheelMove, onWheelEnd, onMovementStart, onMove, onAimChange, onAimClear, onRange, adventurerGuideEnabled, adventurerGuideObjectives, onGuideToggle, onZoom, onClass, classId, availableClassIds, showRange, weaponLabel, inventoryPanelOpen, audioVolume, onAudioVolumeChange, interfaceScale, onInterfaceScaleChange, landscapeMode, aimEnabled, onToggleLandscape, nightLayerEnabledRef }: Props) {
  const [, setNightLayerMenuRevision] = useState(0);
  const controlsRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<{ id: number; originClientX: number; originClientY: number; clientX: number; clientY: number } | null>(null);
  const classSwipePointer = useRef<{ id: number; startX: number; startY: number; changed: boolean } | null>(null);
  const longPressRef = useRef<{ id: number; clientX: number; clientY: number; timer: number } | null>(null);
  const aimPointerRef = useRef<number | null>(null);
  const [aimStick, setAimStick] = useState({ dx: 0, dy: 0, active: false });
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const gamepadConnectionRef = useRef(false);
  const inventoryPanelOpenRef = useRef(inventoryPanelOpen);
  inventoryPanelOpenRef.current = inventoryPanelOpen;
  const gamepadIndexRef = useRef<number>(-1);
  const heldGamepadButtonsRef = useRef(new Set<number>());
  const [menuOpen, setMenuOpen] = useState(false);
  const lastTouchActionAt = useRef(0);
  const runTouchAction = (event: PointerEvent<HTMLElement>, action: () => void) => {
    if (event.pointerType === 'mouse') return;
    event.preventDefault();
    event.stopPropagation();
    lastTouchActionAt.current = Date.now();
    action();
  };
  const runClickAction = (event: MouseEvent<HTMLElement>, action: () => void) => {
    if (event.detail !== 0 && Date.now() - lastTouchActionAt.current < 800) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    action();
  };
  useEffect(() => { if (flagWheelOpen || inventoryPanelOpen) setMenuOpen(false); }, [flagWheelOpen, inventoryPanelOpen]);
  const [stick, setStick] = useState({ x: 0, y: 0, dx: 0, dy: 0, active: false });
  const classOrder = availableClassIds.includes(classId) ? availableClassIds : [classId];
  const nextClass = classOrder[(classOrder.indexOf(classId) + 1) % classOrder.length];
  const zoomLevels = getGameZoomLevels();
  const zoomLevelIndex = zoomLevels.indexOf(gameZoom as (typeof zoomLevels)[number]);
  const actionBVisible = campMenuVisible || buildCartVisible || storeToHouseVisible || storeToCartVisible;
  const actionBDisabled = campMenuVisible || buildCartVisible ? false
    : storeToHouseVisible ? storeToHouseDisabled
    : storeToCartVisible ? storeToCartDisabled : true;
  const actionBLabel = campMenuVisible ? (campMenuActionLabel ?? 'Abrir menu do acampamento')
    : buildCartVisible ? 'Construir burrinho e carroça'
    : storeToHouseVisible ? 'Guardar tudo no baú'
    : storeToCartVisible ? 'Guardar tudo no carrinho'
    : 'Ação B indisponível';
  const cartAutomationLabel = cartAutomationBuilding
    ? `${cartAutomationRunning ? 'Pausar' : 'Retomar'} automação da ${cartAutomationBuilding === 'refinery' ? 'refinaria' : cartAutomationBuilding === 'tecelaria' ? 'tecelaria' : 'fogueira'}`
    : cartNeedsCall ? 'Chamar burrinho' : cartFollowing ? 'Parar burrinho' : 'Chamar burrinho';
  const runActionB = () => {
    if (!actionBVisible || actionBDisabled) return;
    if (campMenuVisible) onOpenCampMenu();
    else if (buildCartVisible) onBuildCart();
    else if (storeToHouseVisible) onStoreToHouse();
    else if (storeToCartVisible) onStoreToCart();
  };

  const gamepadCallbacksRef = useRef({
    onMove, onAimChange, onAimClear, onInventoryToggle, onInventoryNavigate, onInventoryConfirm, onInventoryDiscard, onCartToggle, onExitRequest, exitConfirmationOpen, onExitNavigate, onExitConfirm, pauseOpen, pauseAvailable, onPauseRequest, onPauseNavigate, onPauseConfirm, onWheelAimStart, onWheelAimChange, onWheelAimEnd, onWheelAimCancel, onClass, runActionB,
    nextClass, cartActionVisible,
  });
  gamepadCallbacksRef.current = {
    onMove, onAimChange, onAimClear, onInventoryToggle, onInventoryNavigate, onInventoryConfirm, onInventoryDiscard, onCartToggle, onExitRequest, exitConfirmationOpen, onExitNavigate, onExitConfirm, pauseOpen, pauseAvailable, onPauseRequest, onPauseNavigate, onPauseConfirm, onWheelAimStart, onWheelAimChange, onWheelAimEnd, onWheelAimCancel, onClass, runActionB,
    nextClass, cartActionVisible,
  };

  useEffect(() => {
    let frame = 0;
    let disposed = false;
    let windowFocused = true;
    let gamepadFlagWheelHeld = false;
    let requireNeutralGamepadMovement = false;
    let lastWheelAim = { x: 0, y: 0 };
    const clearGamepadInput = () => {
      gamepadCallbacksRef.current.onMove(0, 0);
      gamepadCallbacksRef.current.onAimClear();
      if (gamepadFlagWheelHeld) gamepadCallbacksRef.current.onWheelAimCancel();
      gamepadFlagWheelHeld = false;
      lastWheelAim = { x: 0, y: 0 };
      heldGamepadButtonsRef.current.clear();
    };
    const setConnection = (connected: boolean) => {
      if (gamepadConnectionRef.current === connected) return;
      gamepadConnectionRef.current = connected;
      setGamepadConnected(connected);
      onGamepadConnectionChange(connected);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (gamepadCallbacksRef.current.pauseOpen) { if (event.key === 'Escape') event.preventDefault(); return; }
      if (event.key !== 'Escape' || event.repeat || event.isComposing) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      gamepadCallbacksRef.current.onExitRequest();
    };
    const onConnected = (event: GamepadEvent) => {
      clearGamepadInput();
      gamepadIndexRef.current = event.gamepad.index;
      setConnection(true);
    };
    const onDisconnected = (event: GamepadEvent) => {
      if (gamepadIndexRef.current !== event.gamepad.index) return;
      clearGamepadInput();
      gamepadIndexRef.current = -1;
      setConnection(false);
    };
    const onFocusLost = () => {
      windowFocused = false;
      clearGamepadInput();
    };
    const onFocus = () => { windowFocused = true; };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') clearGamepadInput();
    };
    const poll = () => {
      if (disposed) return;
      if (windowFocused && document.visibilityState !== 'hidden') {
        let gamepad: Gamepad | null = null;
        try {
          const pads = navigator.getGamepads?.();
          if (pads) {
            const selected = gamepadIndexRef.current >= 0 ? pads[gamepadIndexRef.current] : null;
            gamepad = selected?.connected
              ? selected
              : Array.from(pads).find((candidate): candidate is Gamepad => !!candidate?.connected) ?? null;
          }
        } catch {
          gamepad = null;
        }

        if (!gamepad) {
          if (gamepadIndexRef.current !== -1) {
            clearGamepadInput();
            gamepadIndexRef.current = -1;
          }
          setConnection(false);
        } else {
          if (gamepadIndexRef.current !== gamepad.index) {
            clearGamepadInput();
            gamepadIndexRef.current = gamepad.index;
          }
          setConnection(true);
          const exitModalOpen = gamepadCallbacksRef.current.exitConfirmationOpen;
          const pauseModalOpen = gamepadCallbacksRef.current.pauseOpen;
          const modalOpen = exitModalOpen || pauseModalOpen;
          const rawMovement = normalizeGamepadMovement(gamepad.axes[0], gamepad.axes[1]);
          if (pauseModalOpen) requireNeutralGamepadMovement = true;
          else if (requireNeutralGamepadMovement && Math.hypot(rawMovement.x, rawMovement.y) <= 0.12) requireNeutralGamepadMovement = false;
          const movement = modalOpen || requireNeutralGamepadMovement ? { x: 0, y: 0 } : rawMovement;
          const moveX = movement.x;
          const moveY = movement.y;
          const aimX = modalOpen ? 0 : normalizeGamepadAxis(gamepad.axes[2]);
          const aimY = modalOpen ? 0 : normalizeGamepadAxis(gamepad.axes[3]);
          const flagWheelModifier = !modalOpen && isGamepadButtonPressed(gamepad.buttons[GAMEPAD_BUTTON_RIGHT_BUMPER]); // RB / bumper direito
          gamepadCallbacksRef.current.onMove(moveX, moveY);
          if (modalOpen) gamepadCallbacksRef.current.onAimClear();
          if (modalOpen && gamepadFlagWheelHeld) {
            gamepadFlagWheelHeld = false;
            gamepadCallbacksRef.current.onWheelAimCancel();
            lastWheelAim = { x: 0, y: 0 };
          }
          if (flagWheelModifier) {
            if (!gamepadFlagWheelHeld) {
              gamepadFlagWheelHeld = true;
              lastWheelAim = { x: 0, y: 0 };
              gamepadCallbacksRef.current.onAimClear();
              gamepadCallbacksRef.current.onWheelAimStart();
            }
            lastWheelAim = { x: aimX, y: aimY };
            gamepadCallbacksRef.current.onWheelAimChange(aimX, aimY);
          } else {
            if (gamepadFlagWheelHeld) {
              gamepadFlagWheelHeld = false;
              gamepadCallbacksRef.current.onWheelAimEnd(lastWheelAim.x, lastWheelAim.y);
              lastWheelAim = { x: 0, y: 0 };
            }
            if (Math.hypot(aimX, aimY) > 0) gamepadCallbacksRef.current.onAimChange(aimX, aimY);
          }

          const buttonActions: Array<[number, () => void]> = [
            [GAMEPAD_BUTTON_RIGHT_TRIGGER, () => { if (!gamepadCallbacksRef.current.exitConfirmationOpen && !gamepadCallbacksRef.current.pauseOpen && inventoryPanelOpenRef.current) gamepadCallbacksRef.current.onInventoryDiscard(); }],
            [GAMEPAD_BUTTON_DPAD_UP, () => { if (!gamepadCallbacksRef.current.exitConfirmationOpen && inventoryPanelOpenRef.current) gamepadCallbacksRef.current.onInventoryNavigate('up'); }],
            [GAMEPAD_BUTTON_DPAD_DOWN, () => { if (!gamepadCallbacksRef.current.exitConfirmationOpen && inventoryPanelOpenRef.current) gamepadCallbacksRef.current.onInventoryNavigate('down'); }],
            [GAMEPAD_BUTTON_DPAD_LEFT, () => {
              if (gamepadCallbacksRef.current.exitConfirmationOpen) gamepadCallbacksRef.current.onExitNavigate('left');
              else if (gamepadCallbacksRef.current.pauseOpen) gamepadCallbacksRef.current.onPauseNavigate('left');
              else if (inventoryPanelOpenRef.current) gamepadCallbacksRef.current.onInventoryNavigate('left');
            }],
            [GAMEPAD_BUTTON_DPAD_RIGHT, () => {
              if (gamepadCallbacksRef.current.exitConfirmationOpen) gamepadCallbacksRef.current.onExitNavigate('right');
              else if (gamepadCallbacksRef.current.pauseOpen) gamepadCallbacksRef.current.onPauseNavigate('right');
              else if (inventoryPanelOpenRef.current) gamepadCallbacksRef.current.onInventoryNavigate('right');
            }],
            [GAMEPAD_BUTTON_BACK, () => { if (gamepadCallbacksRef.current.exitConfirmationOpen || gamepadCallbacksRef.current.pauseOpen) return; if (gamepadCallbacksRef.current.pauseAvailable) gamepadCallbacksRef.current.onPauseRequest(); else gamepadCallbacksRef.current.onExitRequest(); }],
            [9, () => { if (!gamepadCallbacksRef.current.exitConfirmationOpen && !gamepadCallbacksRef.current.pauseOpen) setMenuOpen(value => !value); }],
            [2, () => { if (!gamepadCallbacksRef.current.exitConfirmationOpen && !gamepadCallbacksRef.current.pauseOpen) gamepadCallbacksRef.current.onInventoryToggle(); }],
            [1, () => {
              if (gamepadCallbacksRef.current.exitConfirmationOpen) gamepadCallbacksRef.current.onExitConfirm();
              else if (gamepadCallbacksRef.current.pauseOpen) gamepadCallbacksRef.current.onPauseConfirm();
              else if (!gamepadCallbacksRef.current.onInventoryConfirm()) gamepadCallbacksRef.current.runActionB();
            }],
            [0, () => { if (!gamepadCallbacksRef.current.exitConfirmationOpen && !gamepadCallbacksRef.current.pauseOpen && classOrder.length > 1) gamepadCallbacksRef.current.onClass(gamepadCallbacksRef.current.nextClass); }],
            [3, () => {
              if (!gamepadCallbacksRef.current.exitConfirmationOpen && !gamepadCallbacksRef.current.pauseOpen && gamepadCallbacksRef.current.cartActionVisible) gamepadCallbacksRef.current.onCartToggle();
            }],
          ];
          for (const [buttonIndex, action] of buttonActions) {
            const pressed = isGamepadButtonPressed(gamepad.buttons[buttonIndex]);
            const wasPressed = heldGamepadButtonsRef.current.has(buttonIndex);
            if (pressed && !wasPressed) action();
            if (pressed) heldGamepadButtonsRef.current.add(buttonIndex);
            else heldGamepadButtonsRef.current.delete(buttonIndex);
          }
        }
      }
      frame = window.requestAnimationFrame(poll);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    window.addEventListener('blur', onFocusLost);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    onGamepadConnectionChange(false);
    poll();
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
      window.removeEventListener('blur', onFocusLost);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearGamepadInput();
      gamepadIndexRef.current = -1;
    };
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!shouldStartMovementPointer(e.target)) { e.preventDefault(); e.stopPropagation(); return; }
    if (activePointer.current) return;
    e.preventDefault();
    onMovementStart();
    if (onFlagTap(e.clientX, e.clientY)) return;
    const controls = controlsRef.current;
    if (!controls) return;
    const { rect, scaleX, scaleY } = getControlsMetrics(controls);
    activePointer.current = { id: e.pointerId, originClientX: e.clientX, originClientY: e.clientY, clientX: e.clientX, clientY: e.clientY };
    longPressRef.current = { id: e.pointerId, clientX: e.clientX, clientY: e.clientY, timer: window.setTimeout(() => {
      const pending = longPressRef.current;
      if (!pending || pending.id !== e.pointerId || activePointer.current?.id !== e.pointerId) return;
      activePointer.current = null;
      longPressRef.current = null;
      onMove(0, 0);
      setStick(current => ({ ...current, dx: 0, dy: 0, active: false }));
      onLongPress(pending.clientX, pending.clientY, pending.id);
    }, 400) };
    e.currentTarget.setPointerCapture(e.pointerId);
    setStick({ x: (e.clientX - rect.left) / scaleX, y: (e.clientY - rect.top) / scaleY, dx: 0, dy: 0, active: true });
    onMove(0, 0);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (flagWheelOpen && e.pointerId === flagWheelPointerId) { onWheelMove(e.clientX, e.clientY, e.pointerId); return; }
    const active = activePointer.current;
    if (!active || active.id !== e.pointerId) return;
    e.preventDefault();
    const pending = longPressRef.current;
    if (pending?.id === e.pointerId && Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY) > 10) {
      window.clearTimeout(pending.timer);
      longPressRef.current = null;
    }
    const controls = controlsRef.current;
    if (!controls) return;
    const { scaleX, scaleY } = getControlsMetrics(controls);
    const dx = (e.clientX - active.originClientX) / scaleX;
    const dy = (e.clientY - active.originClientY) / scaleY;
    const distance = Math.hypot(dx, dy) || 1;
    const clampScale = Math.min(distance, STICK_RADIUS) / distance;
    const knobX = dx * clampScale;
    const knobY = dy * clampScale;
    setStick(current => ({ ...current, dx: knobX, dy: knobY, active: true }));
    onMove(Math.max(-1, Math.min(1, dx / STICK_RADIUS)), Math.max(-1, Math.min(1, dy / STICK_RADIUS)));
  };

  const resetStick = (e: PointerEvent<HTMLDivElement>) => {
    if (flagWheelOpen && e.pointerId === flagWheelPointerId) { onWheelEnd(e.clientX, e.clientY, e.pointerId); return; }
    if (activePointer.current?.id !== e.pointerId) return;
    const pending = longPressRef.current;
    if (pending?.id === e.pointerId) { window.clearTimeout(pending.timer); longPressRef.current = null; }
    activePointer.current = null;
    onMove(0, 0);
    setStick(current => ({ ...current, dx: 0, dy: 0, active: false }));
  };

  useEffect(() => {
    const resetActiveStick = () => {
      const active = activePointer.current;
      if (!active) return;
      const pending = longPressRef.current;
      if (pending?.id === active.id) {
        window.clearTimeout(pending.timer);
        longPressRef.current = null;
      }
      activePointer.current = null;
      onMove(0, 0);
      setStick(current => ({ ...current, dx: 0, dy: 0, active: false }));
    };
    const resetActiveAim = () => {
      if (aimPointerRef.current === null) return;
      aimPointerRef.current = null;
      onAimClear();
      setAimStick({ dx: 0, dy: 0, active: false });
    };
    const handleBlur = () => { resetActiveStick(); resetActiveAim(); };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') handleBlur();
    };
    if (pauseOpen) handleBlur();
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [onMove, onAimClear, pauseOpen]);

  useEffect(() => {
    if (!aimEnabled || menuOpen || flagWheelOpen) resetAim();
  }, [aimEnabled, menuOpen, flagWheelOpen]);

  useEffect(() => () => { aimPointerRef.current = null; onAimClear(); }, []);

  const releaseAimPointer = () => {
    aimPointerRef.current = null;
    setAimStick({ dx: 0, dy: 0, active: false });
  };

  const resetAim = () => {
    releaseAimPointer();
    onAimClear();
  };

  const onAimPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!aimEnabled) return;
    e.preventDefault();
    e.stopPropagation();
    if (aimPointerRef.current !== null) return;
    aimPointerRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setAimStick({ dx: 0, dy: 0, active: true });
  };

  const onAimPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!aimEnabled || aimPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = rect.width / (e.currentTarget.offsetWidth || rect.width || 1);
    const scaleY = rect.height / (e.currentTarget.offsetHeight || rect.height || 1);
    const dx = (e.clientX - (rect.left + rect.width / 2)) / (scaleX || 1);
    const dy = (e.clientY - (rect.top + rect.height / 2)) / (scaleY || 1);
    const radius = Math.min(e.currentTarget.offsetWidth || rect.width, e.currentTarget.offsetHeight || rect.height) * 0.36;
    const distance = Math.hypot(dx, dy) || 1;
    const scale = Math.min(distance, radius) / distance;
    const knobX = dx * scale;
    const knobY = dy * scale;
    setAimStick({ dx: knobX, dy: knobY, active: true });
    onAimChange(knobX / radius, knobY / radius);
  };

  const onAimPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (aimPointerRef.current !== e.pointerId) return;
    releaseAimPointer();
  };

  const onSecondaryPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!shouldStartClassSwipePointer(e.target)) return;
    const movement = activePointer.current;
    if (!movement || movement.id === e.pointerId || classSwipePointer.current || menuOpen || flagWheelOpen) return;
    // Um segundo toque em um controle deve executar o botão, nunca virar gesto de troca de classe.
    if (e.target instanceof Element && e.target.closest('button, input, select, textarea, a, [role="button"], .mobile-menu-panel')) return;
    e.preventDefault();
    classSwipePointer.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, changed: false };
  };

  const onSecondaryPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const swipe = classSwipePointer.current;
    if (!swipe || swipe.id !== e.pointerId || swipe.changed) return;
    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    if (classOrder.length < 2) return;
    const currentIndex = classOrder.indexOf(classId);
    const nextIndex = (currentIndex + (dx < 0 ? -1 : 1) + classOrder.length) % classOrder.length;
    swipe.changed = true;
    onClass(classOrder[nextIndex]);
  };

  const onSecondaryPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (classSwipePointer.current?.id === e.pointerId) classSwipePointer.current = null;
  };

  return <div className="mobile-controls" ref={controlsRef} aria-label="Controles de celular"
    onPointerDown={onSecondaryPointerDown}
    onPointerMove={onSecondaryPointerMove}
    onPointerUp={onSecondaryPointerEnd}
    onPointerCancel={onSecondaryPointerEnd}>
    {!gamepadConnected && <div className="joystick-touch-area"
      aria-label="Toque na parte inferior para movimentar"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={resetStick}
      onPointerCancel={resetStick}
      onLostPointerCapture={resetStick}
    />}
    {!gamepadConnected && <div className={stick.active ? 'joystick-float is-active' : 'joystick-float'} aria-hidden="true" style={{ left: stick.x, top: stick.y }}>
      <span className="joystick-cross horizontal" />
      <span className="joystick-cross vertical" />
      <span className="joystick-knob" style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} />
      
    </div>}
    {!gamepadConnected && aimEnabled && <div className={aimStick.active ? 'aim-stick is-active' : 'aim-stick'} data-aim-control="true" aria-label="Analógico de mira"
      onPointerDown={onAimPointerDown} onPointerMove={onAimPointerMove}
      onPointerUp={onAimPointerEnd} onPointerCancel={onAimPointerEnd} onLostPointerCapture={onAimPointerEnd}>
      <span className="aim-stick-knob" style={{ transform: `translate(${aimStick.dx}px, ${aimStick.dy}px)` }} />
    </div>}
    {!gamepadConnected && <button className="mobile-menu-trigger" type="button" aria-label="Abrir menu de controles" aria-expanded={menuOpen} onPointerDown={event => runTouchAction(event, () => setMenuOpen(value => !value))} onClick={event => runClickAction(event, () => setMenuOpen(value => !value))}>
      <span>{menuOpen ? '×' : '☰'}</span>
    </button>}
    {adventurerGuideEnabled && !menuOpen && (() => {
      const mission = !([adventurerGuideObjectives.cartFound, adventurerGuideObjectives.woodCollected, adventurerGuideObjectives.cartRepaired].every(Boolean)) ? 1
        : !([adventurerGuideObjectives.mission2WoodCollected, adventurerGuideObjectives.mission2StoneCollected, adventurerGuideObjectives.mission2CottonCollected].every(Boolean)) ? 2
        : !([adventurerGuideObjectives.campfireBuilt, adventurerGuideObjectives.lakeFound, adventurerGuideObjectives.fishingRodAvailable].every(Boolean)) ? 3
        : !([adventurerGuideObjectives.mission4WoodCollected, adventurerGuideObjectives.campfireReached, adventurerGuideObjectives.chestBuilt].every(Boolean)) ? 4
        : !([adventurerGuideObjectives.itemStored, adventurerGuideObjectives.refineryStoneRemaining === 0, adventurerGuideObjectives.refineryWoodRemaining === 0].every(Boolean)) ? 5
        : !([adventurerGuideObjectives.refineryBuilt, adventurerGuideObjectives.stoneRefined, adventurerGuideObjectives.nightSurvived].every(Boolean)) ? 6
        : !([adventurerGuideObjectives.mission7WoodCollected, adventurerGuideObjectives.mission7CottonCollected, adventurerGuideObjectives.mission7StoneCollected].every(Boolean)) ? 7
        : !([adventurerGuideObjectives.tecelariaBuilt, adventurerGuideObjectives.cottonRefined, adventurerGuideObjectives.wolvesKilled >= 2].every(Boolean)) ? 8 : 9;
      const objectives = mission === 1 ? [
        { label: 'Encontrar a carroça', done: adventurerGuideObjectives.cartFound },
        { icon: 'wood', total: CART_REPAIR_WOOD, remaining: adventurerGuideObjectives.woodRemaining, done: adventurerGuideObjectives.woodCollected },
        { label: 'Consertar carroça', done: adventurerGuideObjectives.cartRepaired },
      ] : mission === 2 ? [
        { icon: 'wood', total: 5, remaining: adventurerGuideObjectives.mission2WoodRemaining, done: adventurerGuideObjectives.mission2WoodCollected },
        { icon: 'stone', total: 5, remaining: adventurerGuideObjectives.mission2StoneRemaining, done: adventurerGuideObjectives.mission2StoneCollected },
        { icon: 'cotton', total: 5, remaining: adventurerGuideObjectives.mission2CottonRemaining, done: adventurerGuideObjectives.mission2CottonCollected },
      ] : mission === 3 ? [
        { label: 'Construir a fogueira', done: adventurerGuideObjectives.campfireBuilt },
        { label: 'Encontrar a água', done: adventurerGuideObjectives.lakeFound },
        { label: 'Tentar pescar', done: adventurerGuideObjectives.fishingRodAvailable },
      ] : mission === 4 ? [
        { icon: 'wood', total: CAMP_CHEST_WOOD, remaining: adventurerGuideObjectives.mission4WoodRemaining, done: adventurerGuideObjectives.mission4WoodCollected },
        { label: 'Voltar à fogueira', done: adventurerGuideObjectives.campfireReached },
        { label: 'Construir o baú', done: adventurerGuideObjectives.chestBuilt },
      ] : mission === 5 ? [
        { label: 'Guardar um item no baú', done: adventurerGuideObjectives.itemStored },
        { icon: 'stone', total: 15, remaining: adventurerGuideObjectives.refineryStoneRemaining, done: adventurerGuideObjectives.refineryStoneRemaining === 0 },
        { icon: 'wood', total: 20, remaining: adventurerGuideObjectives.refineryWoodRemaining, done: adventurerGuideObjectives.refineryWoodRemaining === 0 },
      ] : mission === 6 ? [
        { label: 'Construir a refinaria', done: adventurerGuideObjectives.refineryBuilt },
        { label: 'Refinar uma pedra', done: adventurerGuideObjectives.stoneRefined },
        { label: 'Sobreviver a uma noite inteira', done: adventurerGuideObjectives.nightSurvived },
      ] : mission === 7 ? [
        { icon: 'wood', total: 15, remaining: adventurerGuideObjectives.mission7WoodRemaining, done: adventurerGuideObjectives.mission7WoodCollected },
        { icon: 'cotton', total: 8, remaining: adventurerGuideObjectives.mission7CottonRemaining, done: adventurerGuideObjectives.mission7CottonCollected },
        { icon: 'stone', total: 8, remaining: adventurerGuideObjectives.mission7StoneRemaining, done: adventurerGuideObjectives.mission7StoneCollected },
      ] : mission === 8 ? [
        { label: 'Construir a tecelaria', done: adventurerGuideObjectives.tecelariaBuilt },
        { label: 'Refinar algodão', done: adventurerGuideObjectives.cottonRefined },
        { label: `Matar 2 lobos (${Math.min(2, adventurerGuideObjectives.wolvesKilled)}/2)`, done: adventurerGuideObjectives.wolvesKilled >= 2 },
      ] : [
        { label: `Matar 3 galinhas (${Math.min(3, adventurerGuideObjectives.chickensKilled)}/3)`, done: adventurerGuideObjectives.chickensKilled >= 3 },
        { label: 'Refinar couro', done: adventurerGuideObjectives.leatherRefined },
        { label: `Sobreviver a 5 noites (${Math.min(5, adventurerGuideObjectives.survivedNights)}/5)`, done: adventurerGuideObjectives.survivedNights >= 5 },
      ];
      const doneCount = objectives.filter(objective => objective.done).length;
      return <aside className="adventurer-guide-panel" aria-label={`Guia do Aventureiro, missão número ${mission}`}>
        <header className="adventurer-guide-heading"><strong>{mission === 9 && doneCount === 3 ? 'Guia do Aventureiro · Fim' : `Guia do Aventureiro · Missão ${mission}`}</strong><span>{doneCount}/3</span></header>
        {objectives.map((objective, index) => <div key={index} className={objective.icon ? `adventurer-guide-objective is-wood-only${objective.done ? ' is-complete' : ''}` : `adventurer-guide-objective is-text-only${objective.done ? ' is-complete' : ''}`}>
          {objective.icon ? <><span className="adventurer-guide-art" aria-hidden="true"><img src={`/assets/items/${objective.icon}.png`} alt="" draggable={false} /></span><b aria-label={`Coletadas ${objective.total - objective.remaining} de ${objective.total} unidades`}>{objective.total - objective.remaining}/{objective.total}</b></> : <span className="adventurer-guide-label">{objective.label}</span>}
          <i aria-hidden="true" />
        </div>)}
      </aside>;
    })()}
    {!gamepadConnected && <div className="mobile-quick-buttons" aria-label="Controles de ação">
      <div className="mobile-action-diamond" aria-label="Ações Y, X, B e A">
        <button type="button" className={cartActionVisible ? 'game-action-button action-y is-active' : 'game-action-button action-y'} disabled={!cartActionVisible} aria-disabled={!cartActionVisible} aria-label={cartAutomationLabel} title={cartAutomationLabel} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); if (cartActionVisible) onCartToggle(); }}>
          Y<span className={cartMoving ? 'game-action-status is-moving' : 'game-action-status is-stopped'} aria-hidden="true" />
        </button>
        <button type="button" className="game-action-button action-x is-active" aria-label="X: abrir mochila, baú e carrinho" title="X: abrir mochila, baú e carrinho" onPointerDown={event => runTouchAction(event, () => { setMenuOpen(false); onInventoryToggle(); })} onClick={event => runClickAction(event, () => { setMenuOpen(false); onInventoryToggle(); })}>X</button>
        <button type="button" className={actionBVisible && !actionBDisabled ? 'game-action-button action-b is-active' : 'game-action-button action-b'} disabled={!actionBVisible || actionBDisabled} aria-disabled={!actionBVisible || actionBDisabled} aria-label={actionBLabel} title={actionBLabel} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); if (actionBVisible && !actionBDisabled) runActionB(); }}>
          B
        </button>
        <button type="button" className="game-action-button action-a is-active" disabled={classOrder.length < 2} aria-label={`A: trocar classe para ${CLASSES[nextClass].label}`} title={`A: trocar classe para ${CLASSES[nextClass].label}`} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); if (classOrder.length > 1) onClass(nextClass); }}>A</button>
      </div>
    </div>}
    {menuOpen && <div
      className="mobile-menu-backdrop"
      aria-hidden="true"
      onPointerDown={event => { if (event.pointerType !== 'mouse') { event.preventDefault(); event.stopPropagation(); lastTouchActionAt.current = Date.now(); setMenuOpen(false); } else event.stopPropagation(); }}
      onClick={event => { event.stopPropagation(); if (event.detail !== 0 && Date.now() - lastTouchActionAt.current < 800) return; setMenuOpen(false); }}
    />}
    {menuOpen && <div className="mobile-menu-panel" role="dialog" aria-label="Menu de jogo">
      <div className="mobile-menu-heading"><span>MENU</span><button type="button" aria-label="Fechar menu" onPointerDown={event => runTouchAction(event, () => setMenuOpen(false))} onClick={event => runClickAction(event, () => setMenuOpen(false))}>×</button></div>
      {pauseAvailable ? <div className="menu-action-list menu-pause-action"><button type="button" onPointerDown={event => runTouchAction(event, () => { setMenuOpen(false); onPauseRequest(); })} onClick={event => runClickAction(event, () => { setMenuOpen(false); onPauseRequest(); })}><span>Pausar</span><b>Ⅱ</b></button></div> : <p className="menu-pause-unavailable">Pausa indisponível no modo Duo</p>}
      <div className="menu-section-label">ÁUDIO</div>
      <div className="menu-audio-volume">
        <label htmlFor="game-master-volume">Volume geral <strong>{Math.round(audioVolume * 100)}%</strong></label>
        <input id="game-master-volume" type="range" min="0" max="1" step="0.01" value={audioVolume} onChange={event => onAudioVolumeChange(Number(event.currentTarget.value))} aria-label="Volume geral do jogo" />
        <div className="menu-audio-volume-labels"><span>Silencioso</span><span>Máximo</span></div>
      </div>
      <div className="menu-section-label">AVENTURA</div>
      <div className="menu-action-list">
        <button type="button" className={adventurerGuideEnabled ? 'selected' : ''} aria-pressed={adventurerGuideEnabled} onPointerDown={event => runTouchAction(event, onGuideToggle)} onClick={event => runClickAction(event, onGuideToggle)}><span>Guia do Aventureiro</span><b>{adventurerGuideEnabled ? 'ATIVO' : 'OFF'}</b></button>
      </div>
      <div className="menu-section-label">VISUALIZAÇÃO</div>
      <div className="menu-action-list">
        <button type="button" className={showRange ? 'selected' : ''} aria-pressed={showRange} onPointerDown={event => runTouchAction(event, onRange)} onClick={event => runClickAction(event, onRange)}><span>◉ Alcance</span><b>{showRange ? 'ATIVO' : 'OFF'}</b></button>
        <div className="menu-zoom-row"><span>Zoom do jogo</span><div className="menu-zoom-controls"><button type="button" aria-label="Diminuir zoom do jogo" disabled={zoomLevelIndex === 2} aria-disabled={zoomLevelIndex === 2} onPointerDown={event => runTouchAction(event, () => onZoom(-0.15))} onClick={event => runClickAction(event, () => onZoom(-0.15))}>−</button><span className="menu-zoom-levels" role="img" aria-label={`Nível ${zoomLevelIndex + 1} de 3`}>{[...zoomLevels].reverse().map(level => <i key={level} className={level === gameZoom ? 'selected' : ''} />)}</span><button type="button" aria-label="Aumentar zoom do jogo" disabled={zoomLevelIndex === 0} aria-disabled={zoomLevelIndex === 0} onPointerDown={event => runTouchAction(event, () => onZoom(0.15))} onClick={event => runClickAction(event, () => onZoom(0.15))}>+</button></div></div>
        <button type="button" className={landscapeMode ? 'selected' : ''} aria-pressed={landscapeMode} onPointerDown={event => runTouchAction(event, onToggleLandscape)} onClick={event => runClickAction(event, onToggleLandscape)}><span>Jogar com celular deitado</span><b>{landscapeMode ? 'ATIVO' : 'TENTAR'}</b></button>
        <div className="menu-interface-scale" role="group" aria-label="Escala dos controles">
          <span>Escala dos controles</span>
          <div className="menu-interface-scale-options">
            {([70, 100, 130] as const).map(scale => <button key={scale} type="button" className={interfaceScale === scale ? 'selected' : ''} aria-pressed={interfaceScale === scale} onPointerDown={event => runTouchAction(event, () => onInterfaceScaleChange(scale))} onClick={event => runClickAction(event, () => onInterfaceScaleChange(scale))}>{scale}%</button>)}
          </div>
        </div>
      </div>
      <div className="menu-section-label">DIAGNÓSTICO</div>
      <div className="menu-action-list">
        <button type="button" className={nightLayerEnabledRef.current ? 'selected' : ''} aria-pressed={nightLayerEnabledRef.current} onPointerDown={event => runTouchAction(event, () => { nightLayerEnabledRef.current = !nightLayerEnabledRef.current; setNightLayerMenuRevision(value => value + 1); })} onClick={event => runClickAction(event, () => { nightLayerEnabledRef.current = !nightLayerEnabledRef.current; setNightLayerMenuRevision(value => value + 1); })}><span>Camada de noite</span><b>{nightLayerEnabledRef.current ? 'LIGADA' : 'DESLIGADA'}</b></button>
        <p className="menu-hint">Desliga somente a camada visual de noite durante o diagnóstico</p>
      </div>
      <div className="menu-weapon"><span>ARMA ATUAL</span><strong>{weaponLabel}</strong></div>
    </div>}

  </div>;
}
