/** Testa a interseção de um ponto do mundo, expandido pela margem, com o viewport em coordenadas de mundo. */
export function isWorldRectVisible(
  x: number,
  y: number,
  margin: number,
  left: number,
  top: number,
  viewW: number,
  viewH: number,
): boolean {
  return x + margin >= left
    && x - margin <= left + viewW
    && y + margin >= top
    && y - margin <= top + viewH;
}
