import type { DeckConfig, DeckSaveResult, DeckSaveStatus } from './types.js';

export interface SaveCoordinatorOptions {
  initialRevision: number;
  autosaveDelayMs: number;
  getConfig: () => DeckConfig;
  onSave?: (
    config: DeckConfig,
    meta: { revision: number }
  ) => void | DeckSaveResult | Promise<void | DeckSaveResult>;
  onStatusChange: (status: DeckSaveStatus) => void;
  onSaved: (config: DeckConfig) => void;
}

/**
 * Coordinates manual saves, debounced autosaves, generation tracking, and
 * out-of-order response reconciliation for PallattuDeck.
 */
export class SaveCoordinator {
  private options: SaveCoordinatorOptions;
  private status: DeckSaveStatus;
  private generation = 0;
  private savedGeneration = 0;
  private nextRequestId = 0;
  private latestAppliedRequestId = 0;
  private inFlightCount = 0;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private lifecycleEpoch = 0;

  constructor(options: SaveCoordinatorOptions) {
    this.options = options;
    this.status = {
      status: 'clean',
      revision: Math.max(1, options.initialRevision),
    };
  }

  getStatus(): DeckSaveStatus {
    return { ...this.status };
  }

  markDirty(): void {
    if (this.destroyed) return;
    this.generation += 1;
    if (this.inFlightCount === 0) {
      this.status = {
        ...this.status,
        status: 'dirty',
        error: undefined,
      };
      this.options.onStatusChange(this.getStatus());
    }
    this.scheduleAutosave();
  }

  private scheduleAutosave(): void {
    if (this.destroyed) return;
    if (this.options.autosaveDelayMs <= 0 || !this.options.onSave) return;
    if (this.autosaveTimer !== null) clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      if (this.destroyed) return;
      if (this.generation > this.savedGeneration && this.inFlightCount === 0) {
        void this.save().catch(() => {});
      }
    }, this.options.autosaveDelayMs);
  }

  async save(): Promise<DeckConfig> {
    if (this.destroyed) throw new Error('Cannot save a destroyed deck. Mount it before saving.');
    const epoch = this.lifecycleEpoch;
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }

    const baseConfig = this.options.getConfig();
    const targetGeneration = this.generation;
    const requestId = ++this.nextRequestId;
    const baseRevision = this.status.revision;
    const configToSave: DeckConfig = { ...baseConfig, revision: baseRevision };

    this.inFlightCount += 1;
    this.status = {
      ...this.status,
      status: 'saving',
      error: undefined,
    };
    this.options.onStatusChange(this.getStatus());

    if (!this.options.onSave) {
      this.inFlightCount = Math.max(0, this.inFlightCount - 1);
      if (this.destroyed) return configToSave;
      const nextRevision = Math.max(this.status.revision, baseRevision + 1);
      this.latestAppliedRequestId = Math.max(this.latestAppliedRequestId, requestId);
      this.savedGeneration = Math.max(this.savedGeneration, targetGeneration);
      const hasNewerEdits = this.generation > this.savedGeneration;
      this.status = {
        status: hasNewerEdits ? 'dirty' : 'saved',
        revision: nextRevision,
        lastSavedAt: Date.now(),
      };
      this.options.onStatusChange(this.getStatus());
      const savedSnapshot = { ...configToSave, revision: nextRevision };
      this.options.onSaved(savedSnapshot);
      return savedSnapshot;
    }

    try {
      const res = await this.options.onSave(configToSave, { revision: baseRevision });
      if (this.destroyed || epoch !== this.lifecycleEpoch) return configToSave;
      this.inFlightCount = Math.max(0, this.inFlightCount - 1);

      // Ignore stale out-of-order responses from earlier save requests, but settle 'saving' once all finish
      if (requestId < this.latestAppliedRequestId) {
        if (this.inFlightCount === 0 && this.status.status === 'saving') {
          this.status = {
            ...this.status,
            status: this.generation > this.savedGeneration ? 'dirty' : 'saved',
          };
          this.options.onStatusChange(this.getStatus());
          if (this.generation > this.savedGeneration) {
            this.scheduleAutosave();
          }
        }
        return { ...configToSave, revision: this.status.revision };
      }
      this.latestAppliedRequestId = requestId;

      if (res && typeof res === 'object' && res.conflict) {
        const conflictRevision = Math.max(
          this.status.revision,
          typeof res.revision === 'number' ? res.revision : baseRevision
        );
        this.status = {
          status: 'conflict',
          revision: conflictRevision,
          error: 'Save conflict detected.',
        };
        this.options.onStatusChange(this.getStatus());
        return { ...configToSave, revision: conflictRevision };
      }

      const rawNext =
        res && typeof res === 'object' && typeof res.revision === 'number'
          ? res.revision
          : baseRevision + 1;
      const nextRevision = Math.max(this.status.revision, rawNext);
      this.savedGeneration = Math.max(this.savedGeneration, targetGeneration);

      const hasNewerEdits = this.generation > this.savedGeneration;
      const nextStatus: DeckSaveStatus['status'] =
        this.inFlightCount > 0 ? 'saving' : hasNewerEdits ? 'dirty' : 'saved';

      this.status = {
        status: nextStatus,
        revision: nextRevision,
        lastSavedAt: Date.now(),
      };
      this.options.onStatusChange(this.getStatus());
      const savedSnapshot = { ...configToSave, revision: nextRevision };
      this.options.onSaved(savedSnapshot);

      if (hasNewerEdits && this.inFlightCount === 0) {
        this.scheduleAutosave();
      }
      return savedSnapshot;
    } catch (err) {
      if (this.destroyed || epoch !== this.lifecycleEpoch) throw err;
      this.inFlightCount = Math.max(0, this.inFlightCount - 1);
      if (requestId >= this.latestAppliedRequestId) {
        this.latestAppliedRequestId = requestId;
        const msg = err instanceof Error ? err.message : String(err);
        this.status = {
          status: this.inFlightCount > 0 ? 'saving' : 'error',
          revision: this.status.revision,
          error: msg,
        };
        this.options.onStatusChange(this.getStatus());
      } else if (this.inFlightCount === 0 && this.status.status === 'saving') {
        this.status = {
          ...this.status,
          status: this.generation > this.savedGeneration ? 'dirty' : 'saved',
        };
        this.options.onStatusChange(this.getStatus());
      }
      throw err;
    }
  }

  resume(): void {
    if (!this.destroyed) return;
    this.destroyed = false;
    if (this.generation > this.savedGeneration) this.scheduleAutosave();
  }

  destroy(): void {
    this.destroyed = true;
    this.lifecycleEpoch += 1;
    this.inFlightCount = 0;
    if (this.status.status === 'saving') {
      this.status = {
        ...this.status,
        status: this.generation > this.savedGeneration ? 'dirty' : 'clean',
      };
    }
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }
}
