import type { DocPage } from './docs-types.js';

export const DIFF_API_PAGES: DocPage[] = [
  {
    id: 'diff-api',
    title: 'Diff API (@pallattu/diff)',
    category: 'API Reference',
    summary:
      'Zero-dependency structured diff and approval viewer supporting Myers text diffs, nested JSON/object path diffs, keyed tabular cell deltas, selective patch application, and <pallattu-diff>.',
    keywords: [
      'diff',
      'compare',
      'approval',
      'myers',
      'PallattuDiff',
      'pallattu-diff',
      'diffText',
      'diffJson',
      'diffTable',
      'applyTableDiffDecisions',
    ],
    sections: [
      {
        id: 'diff-quickstart',
        heading: 'Quick Start (Structured Diffs & Approval Viewer)',
        paragraphs: [
          'Install @pallattu/diff standalone with zero runtime dependencies and zero sibling @pallattu/* imports. Compare text, nested JSON configs, or keyed tabular imports, then let reviewers accept or reject individual changes before merging.',
        ],
        codeTabs: [
          {
            label: 'Interactive Approval',
            language: 'ts',
            content: `import { PallattuDiff, applyTableDiffDecisions, diffTable } from '@pallattu/diff';

const beforeRows = [{ id: 1, sku: 'A-1', price: 25 }, { id: 2, sku: 'B-2', price: 40 }];
const afterRows = [{ id: 1, sku: 'A-1', price: 30 }, { id: 3, sku: 'C-3', price: 15 }];

const diff = diffTable(beforeRows, afterRows, { keyField: 'id' });
const viewer = new PallattuDiff(document.getElementById('diff-host')!, {
  diff,
  layout: 'side-by-side',
  showApprovals: true,
  onDecisionChange: (ev) => {
    const merged = applyTableDiffDecisions(beforeRows, diff, ev.decisions);
    console.log('Accepted:', ev.acceptedCount, 'Merged rows:', merged.length);
  },
});`,
          },
          {
            label: 'Pure Diff & Patch',
            language: 'ts',
            content: `import {
  applyJsonDiffDecisions,
  applyTextDiffDecisions,
  diffJson,
  diffText,
} from '@pallattu/diff';

const td = diffText('alpha\\nbeta\\ngamma', 'alpha\\nbeta2\\ngamma\\ndelta');
const mergedText = applyTextDiffDecisions(td, { [td.hunks[0]!.id]: 'accepted' });

const jd = diffJson({ role: 'viewer' }, { role: 'admin' });
const mergedJson = applyJsonDiffDecisions({ role: 'viewer' }, jd, { [jd.entries[0]!.id]: 'accepted' });`,
          },
        ],
      },
      {
        id: 'diff-exports',
        heading: 'Package Guarantees & Key Exports',
        paragraphs: [
          'All diff calculations, hunk groupings, and selective patch mergers run purely in memory with zero DOM requirements on the core engines.',
        ],
        apiRows: [
          { name: 'PallattuDiff', type: 'Class', description: 'Accessible side-by-side / unified approval viewer with change filters, keyboard jump (n/p/a/r), undo/redo, i18n/RTL, and light/dark --pd-* themes.' },
          { name: 'PallattuDiffElement', type: 'CustomElement', description: 'SSR-safe <pallattu-diff> Web Component preserving approval decisions and filters across DOM reconnection, dispatching pdiff-* events.' },
          { name: 'diffText() / applyTextDiffDecisions()', type: 'Functions', description: 'Myers O(ND) line diff with configurable context hunks and selective hunk patch merge.' },
          { name: 'diffJson() / applyJsonDiffDecisions()', type: 'Functions', description: 'Recursive nested JSON/object path diff with dot/bracket paths and selective path application.' },
          { name: 'diffTable() / applyTableDiffDecisions()', type: 'Functions', description: 'Keyed dataset diff detecting added, removed, modified rows and per-cell deltas.' },
        ],
      },
    ],
  },
];
