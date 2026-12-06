import { useEffect, useRef } from 'react';
import { drawLadino } from '../game/ladino';
import { CONFIG, type ClassId } from '../game/config';

export default function ProfileClassAvatar({ classId }: { classId: ClassId }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 44;
    const height = canvas.clientHeight || 44;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const radius = CONFIG.player.radius;
    ctx.save();
    ctx.translate(width / 2, height * 0.78);
    ctx.scale(Math.min(width / 44, height / 58), Math.min(width / 44, height / 58));
    // O avatar representa a classe escolhida pelas cores e silhueta; não desenha
    // arma flutuante, evitando que partes do arco apareçam no ícone de outras classes.
    drawLadino(ctx, classId, radius, { walking: false, phase: 0, breath: 0, carry: false, direction: 'front' });
    ctx.restore();
  }, [classId]);
  return <canvas ref={canvasRef} className="player-profile-avatar-canvas" aria-hidden="true" />;
}
