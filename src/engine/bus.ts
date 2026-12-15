// In-memory MQTT-style Event Bus (Spec Section 2 & Tech Doc 12.2)
export type BusListener = (msg: unknown, topic: string) => void;

export class EventBus {
  private listeners = new Map<string, Set<BusListener>>();

  on(pattern: string, fn: BusListener): () => void {
    let set = this.listeners.get(pattern);
    if (!set) {
      set = new Set();
      this.listeners.set(pattern, set);
    }
    set.add(fn);
    return () => {
      set?.delete(fn);
    };
  }

  emit(topic: string, msg: unknown): void {
    for (const [pattern, set] of this.listeners.entries()) {
      if (this.matchTopic(pattern, topic)) {
        for (const fn of set) {
          fn(msg, topic);
        }
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }

  private matchTopic(pattern: string, topic: string): boolean {
    if (pattern === '*' || pattern === '#' || pattern === topic) return true;
    if (pattern.includes('{id}')) {
      const prefix = pattern.split('{id}')[0];
      const suffix = pattern.split('{id}')[1];
      return topic.startsWith(prefix) && topic.endsWith(suffix);
    }
    if (pattern.endsWith('/*')) {
      return topic.startsWith(pattern.slice(0, -1));
    }
    return false;
  }
}
