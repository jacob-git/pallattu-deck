import { cloneConfig } from './config.js';
import { validateDeckConfig } from './config-validation.js';
import { diagnoseDeckConfig, type DeckDiagnostic } from './diagnostics.js';
import type { DeckConfig, FieldSchema } from './types.js';

export interface NaturalLanguageAuthoringContext {
  prompt: string;
  config: DeckConfig;
  datasetSchemas: Record<string, FieldSchema[]>;
}

export interface NaturalLanguageProposal {
  /** Proposed replacement DeckConfig produced by the host's LLM/backend. */
  nextConfig: DeckConfig;
  /** Optional explanation returned by the provider. */
  explanation?: string;
}

export interface NaturalLanguagePreviewResult {
  valid: boolean;
  errors: string[];
  diagnostics: DeckDiagnostic[];
  summary: string[];
  explanation?: string;
  nextConfig: DeckConfig | null;
  /** Applies the validated proposal atomically onto the target deck (undoable). */
  apply: () => boolean;
}

export interface NaturalLanguageTargetDeck {
  exportConfig: () => DeckConfig;
  applyConfigSnapshot: (nextConfig: DeckConfig) => void;
  getDatasetSchemas?: () => Record<string, FieldSchema[]>;
}

export interface NaturalLanguageAuthoringAdapterOptions {
  /**
   * Host-supplied provider callback. Pallattu core never makes network calls or
   * transmits data directly; the host controls all LLM/API communication.
   */
  generateProposal: (
    ctx: NaturalLanguageAuthoringContext
  ) => Promise<NaturalLanguageProposal> | NaturalLanguageProposal;
}

export function summarizeConfigDiff(prev: DeckConfig, next: DeckConfig): string[] {
  const summary: string[] = [];
  if (prev.title !== next.title) {
    summary.push(`Title changed from "${prev.title}" to "${next.title}"`);
  }
  if (prev.theme !== next.theme) {
    summary.push(`Theme changed to "${next.theme ?? 'light'}"`);
  }

  const prevIds = new Set(prev.widgets.map((w) => w.id));
  const nextIds = new Set(next.widgets.map((w) => w.id));

  for (const w of next.widgets) {
    if (!prevIds.has(w.id)) {
      summary.push(`Add widget "${w.title}" (${w.type})`);
    }
  }
  for (const w of prev.widgets) {
    if (!nextIds.has(w.id)) {
      summary.push(`Remove widget "${w.title}" (${w.id})`);
    }
  }
  if (prev.filters.length !== next.filters.length) {
    summary.push(`Filters updated (${prev.filters.length} -> ${next.filters.length})`);
  }
  if (summary.length === 0) {
    summary.push('Updated dashboard configuration');
  }
  return summary;
}

/**
 * Creates a provider-neutral natural-language authoring adapter that previews,
 * validates, diagnoses, and atomically applies proposed DeckConfig changes with undo support.
 */
export function createNaturalLanguageAuthoringAdapter(
  options: NaturalLanguageAuthoringAdapterOptions
) {
  return {
    async propose(
      prompt: string,
      deck: NaturalLanguageTargetDeck
    ): Promise<NaturalLanguagePreviewResult> {
      const currentConfig = cloneConfig(deck.exportConfig());
      const datasetSchemas = deck.getDatasetSchemas?.() ?? {};
      const proposal = await options.generateProposal({
        prompt,
        config: currentConfig,
        datasetSchemas,
      });

      const validation = validateDeckConfig(proposal.nextConfig);
      if (!validation.valid) {
        return {
          valid: false,
          errors: validation.errors,
          diagnostics: [],
          summary: [],
          explanation: proposal.explanation,
          nextConfig: null,
          apply: () => false,
        };
      }

      const clonedNext = cloneConfig(proposal.nextConfig);
      const diagnostics = diagnoseDeckConfig(clonedNext, {
        datasetIds: Object.keys(datasetSchemas),
        datasetSchemas,
      });
      const summary = summarizeConfigDiff(currentConfig, clonedNext);

      return {
        valid: true,
        errors: [],
        diagnostics,
        summary,
        explanation: proposal.explanation,
        nextConfig: clonedNext,
        apply: () => {
          deck.applyConfigSnapshot(clonedNext);
          return true;
        },
      };
    },
  };
}
