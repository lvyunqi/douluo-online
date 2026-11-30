/** Share in-flight and completed loads of reusable assets. A failed load can be retried. */
export class ResourceCache<Key, Value> {
  private readonly entries = new Map<Key, Promise<Value>>();
  private readonly load: (key: Key) => Value | PromiseLike<Value>;

  constructor(load: (key: Key) => Value | PromiseLike<Value>) {
    this.load = load;
  }

  get(key: Key): Promise<Value> {
    const cached = this.entries.get(key);
    if (cached) return cached;
    const request = Promise.resolve().then(() => this.load(key)).catch((error) => {
      if (this.entries.get(key) === request) this.entries.delete(key);
      throw error;
    });
    this.entries.set(key, request);
    return request;
  }

  /** Forget cached assets. Existing consumers retain their value or in-flight promise. */
  clear() {
    this.entries.clear();
  }
}

/** Own scene-local allocations. Release runs once in reverse registration order. */
export class ResourceScope {
  private releases: (() => void)[] | undefined = [];

  defer(release: () => void) {
    if (!this.releases) throw Error("Resource scope is already closed");
    this.releases.push(release);
  }

  own<T extends { dispose(): void }>(resource: T): T {
    this.defer(() => resource.dispose());
    return resource;
  }

  dispose() {
    const releases = this.releases;
    if (!releases) return;
    this.releases = undefined;
    const errors: unknown[] = [];
    for (let i = releases.length - 1; i >= 0; i--) {
      try {
        releases[i]();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Resource release failed");
  }
}

/** One active synchronous scene. Close the previous scope before mounting a new scene. */
export class SceneSlot<Key extends string | number | symbol> {
  private active?: { key: Key; scope: ResourceScope };
  private changing = false;

  get key() {
    return this.active?.key;
  }

  enter(key: Key, mount: (scope: ResourceScope) => void) {
    if (this.changing) throw Error("Scene transition is already running");
    if (this.active && Object.is(this.active.key, key)) return false;
    this.changing = true;
    try {
      this.close();
      const scope = new ResourceScope();
      try {
        mount(scope);
      } catch (error) {
        try {
          scope.dispose();
        } catch (releaseError) {
          throw new AggregateError([error, releaseError], "Scene mount and release failed");
        }
        throw error;
      }
      this.active = { key, scope };
      return true;
    } finally {
      this.changing = false;
    }
  }

  clear() {
    if (this.changing) throw Error("Scene transition is already running");
    this.changing = true;
    try {
      this.close();
    } finally {
      this.changing = false;
    }
  }

  private close() {
    const active = this.active;
    this.active = undefined;
    active?.scope.dispose();
  }
}
