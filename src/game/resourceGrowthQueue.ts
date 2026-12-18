export type ResourceGrowthKind = 'tree' | 'cotton' | 'vegetable' | 'rock';

export type ResourceGrowthEvent = {
  at: number;
  id: number;
  kind: ResourceGrowthKind;
  size: 'small' | 'medium';
  grownAt: number;
};

/** Min-heap de eventos: só recursos cujo próximo estágio venceu são visitados. */
export class ResourceGrowthQueue {
  private heap: ResourceGrowthEvent[] = [];

  get size() { return this.heap.length; }

  clear() { this.heap = []; }

  remove(id: number) {
    const heap = this.heap;
    let write = 0;
    for (let read = 0; read < heap.length; read++) {
      const event = heap[read]!;
      if (event.id !== id) heap[write++] = event;
    }
    heap.length = write;
    const events = heap.slice();
    this.heap = [];
    for (const event of events) this.push(event);
  }

  peek(): ResourceGrowthEvent | null { return this.heap[0] ?? null; }

  push(event: ResourceGrowthEvent) {
    const heap = this.heap;
    heap.push(event);
    let index = heap.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (heap[parent]!.at <= event.at) break;
      heap[index] = heap[parent]!;
      index = parent;
    }
    heap[index] = event;
  }

  pop(): ResourceGrowthEvent | null {
    const heap = this.heap;
    if (heap.length === 0) return null;
    const first = heap[0]!;
    const last = heap.pop()!;
    if (heap.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      if (left >= heap.length) break;
      const right = left + 1;
      const child = right < heap.length && heap[right]!.at < heap[left]!.at ? right : left;
      if (heap[child]!.at >= last.at) break;
      heap[index] = heap[child]!;
      index = child;
    }
    heap[index] = last;
    return first;
  }
}
