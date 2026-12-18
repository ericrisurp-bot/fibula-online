/** Índice espacial simples para consultas locais de entidades e obstáculos. */
export type SpatialPoint = { x: number; y: number };

export class SpatialIndex<T extends SpatialPoint> {
  private readonly cells = new Map<string, T[]>();
  private readonly cellSize: number;
  private readonly bounds = new WeakMap<object, { minX: number; minY: number; maxX: number; maxY: number }>();
  private readonly insertionOrder = new WeakMap<object, number>();
  private nextInsertionOrder = 0;
  maxRadius = 0;

  constructor(cellSize = 128) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError('O tamanho da célula espacial deve ser positivo e finito.');
    }
    this.cellSize = cellSize;
  }

  private cellKey(x: number, y: number) {
    return `${x},${y}`;
  }

  insert(item: T, halfWidth = 0, halfHeight = halfWidth) {
    const minX = item.x - halfWidth;
    const minY = item.y - halfHeight;
    const maxX = item.x + halfWidth;
    const maxY = item.y + halfHeight;
    this.bounds.set(item as object, { minX, minY, maxX, maxY });
    this.insertionOrder.set(item as object, this.nextInsertionOrder++);

    const minCellX = Math.floor(minX / this.cellSize);
    const minCellY = Math.floor(minY / this.cellSize);
    const maxCellX = Math.floor(maxX / this.cellSize);
    const maxCellY = Math.floor(maxY / this.cellSize);
    for (let cellY = minCellY; cellY <= maxCellY; cellY++) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
        const key = this.cellKey(cellX, cellY);
        const cell = this.cells.get(key);
        if (cell) cell.push(item);
        else this.cells.set(key, [item]);
      }
    }
    this.maxRadius = Math.max(this.maxRadius, halfWidth, halfHeight);
  }

  queryRectInto(minX: number, minY: number, maxX: number, maxY: number, result: T[], found: Set<T>): T[] {
    result.length = 0;
    found.clear();
    const minCellX = Math.floor(minX / this.cellSize);
    const minCellY = Math.floor(minY / this.cellSize);
    const maxCellX = Math.floor(maxX / this.cellSize);
    const maxCellY = Math.floor(maxY / this.cellSize);

    for (let cellY = minCellY; cellY <= maxCellY; cellY++) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
        const cell = this.cells.get(this.cellKey(cellX, cellY));
        if (!cell) continue;
        for (const item of cell) {
          if (found.has(item)) continue;
          const bounds = this.bounds.get(item as object);
          if (!bounds || bounds.maxX < minX || bounds.minX > maxX
            || bounds.maxY < minY || bounds.minY > maxY) continue;
          found.add(item);
          result.push(item);
        }
      }
    }
    result.sort((a, b) =>
      (this.insertionOrder.get(a as object) ?? 0) - (this.insertionOrder.get(b as object) ?? 0));
    return result;
  }

  queryRect(minX: number, minY: number, maxX: number, maxY: number): T[] {
    return this.queryRectInto(minX, minY, maxX, maxY, [], new Set<T>());
  }
}
