import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '..');
const TSC_BIN = join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');

const STARTERS = [
  { name: 'vanilla-ts', files: ['src/main.ts'], jsx: false, experimentalDecorators: false },
  { name: 'react', files: ['src/main.tsx', 'src/App.tsx'], jsx: true, experimentalDecorators: false },
  {
    name: 'nextjs-tailwind',
    files: ['src/lib/transport.ts', 'src/components/AnalyticsWorkspace.tsx'],
    jsx: true,
    experimentalDecorators: false,
  },
  { name: 'vue', files: ['src/App.vue'], jsx: false, experimentalDecorators: false },
  { name: 'angular', files: ['src/app/app.component.ts'], jsx: false, experimentalDecorators: true },
  { name: 'svelte', files: ['src/App.svelte'], jsx: false, experimentalDecorators: false },
];

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Starter verification failed: ${message}`);
  }
}

function collectSourceFiles(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (['.ts', '.tsx', '.vue', '.svelte'].includes(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function extractImportedPallattuPackages(sourceText) {
  const pkgs = new Set();
  const re = /(?:from\s+['"]|import\s+['"])(@pallattu\/[a-z0-9-]+)(?:\/[a-z0-9-/]*)?['"]/g;
  let match;
  while ((match = re.exec(sourceText)) !== null) {
    pkgs.add(match[1]);
  }
  return Array.from(pkgs);
}

function extractSfcScript(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const match = raw.match(/<script\b[^>]*lang=["']ts["'][^>]*>([\s\S]*?)<\/script>/i);
  assert(match, `Expected <script lang="ts"> block in ${filePath}`);
  return match[1];
}

function buildPathsMap() {
  const pkgDirs = [
    'data',
    'layout',
    'transport',
    'ingest',
    'export',
    'charts',
    'table',
    'deck',
    'react',
    'vue',
    'angular',
    'svelte',
  ];
  const paths = {
    '@/*': [join(ROOT, 'starters/nextjs-tailwind/src/*')],
    vue: [join(ROOT, 'node_modules/vue/dist/vue.d.ts')],
  };
  for (const dir of pkgDirs) {
    const pkgName = `@pallattu/${dir}`;
    const dtsEntry = join(ROOT, `packages/${dir}/dist/index.d.ts`);
    assert(existsSync(dtsEntry), `Missing built declarations ${dtsEntry} (run npm run build first)`);
    paths[pkgName] = [dtsEntry];
    paths[`${pkgName}/*`] = [join(ROOT, `packages/${dir}/dist/*.d.ts`)];
  }
  return paths;
}

function main() {
  const rootPkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const expectedRange = `^${rootPkg.version}`;
  const pathsMap = buildPathsMap();
  const workDir = mkdtempSync(join(tmpdir(), 'pallattu-verify-starters-'));

  try {
    const ambientPath = join(workDir, 'ambient.d.ts');
    writeFileSync(
      ambientPath,
      `declare module '*.css';
declare module 'react-dom/client';
declare module '@angular/common';
declare function $state<T>(initial: T): T;
declare function $derived<T>(expr: T): T;
`
    );

    for (let idx = 0; idx < STARTERS.length; idx++) {
      const starter = STARTERS[idx];
      const starterDir = join(ROOT, 'starters', starter.name);
      const manifest = JSON.parse(readFileSync(join(starterDir, 'package.json'), 'utf8'));
      const deps = manifest.dependencies ?? {};

      for (const [dep, ver] of Object.entries(deps)) {
        if (dep.startsWith('@pallattu/')) {
          assert(
            ver === expectedRange,
            `${starter.name}/package.json dependency ${dep} has version "${ver}", expected "${expectedRange}"`
          );
        }
      }

      const allSrc = collectSourceFiles(join(starterDir, 'src'));
      for (const file of allSrc) {
        const imported = extractImportedPallattuPackages(readFileSync(file, 'utf8'));
        for (const pkg of imported) {
          assert(
            Object.prototype.hasOwnProperty.call(deps, pkg),
            `${starter.name} imports "${pkg}" in ${file} without declaring it in dependencies`
          );
        }
      }

      const starterTempDir = join(workDir, starter.name);
      const includeFiles = [ambientPath];
      let hasSfc = false;

      for (const rel of starter.files) {
        const abs = join(starterDir, rel);
        if (rel.endsWith('.vue') || rel.endsWith('.svelte')) {
          hasSfc = true;
          const extracted = join(workDir, `${starter.name}-${rel.replace(/[/\\]/g, '_')}.ts`);
          writeFileSync(extracted, extractSfcScript(abs));
          includeFiles.push(extracted);
        } else {
          includeFiles.push(abs);
        }
      }

      const tsConfigPath = join(workDir, `tsconfig.${starter.name}.json`);
      writeFileSync(
        tsConfigPath,
        JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'ESNext',
              moduleResolution: 'Bundler',
              lib: ['ES2022', 'DOM', 'DOM.Iterable'],
              strict: true,
              noEmit: true,
              skipLibCheck: true,
              baseUrl: ROOT,
              paths: pathsMap,
              ...(starter.jsx ? { jsx: 'react-jsx' } : {}),
              ...(starter.experimentalDecorators ? { experimentalDecorators: true } : {}),
              ...(hasSfc ? { noUnusedLocals: false, noUnusedParameters: false } : {}),
            },
            files: includeFiles,
          },
          null,
          2
        )
      );

      void starterTempDir;
      try {
        execFileSync(TSC_BIN, ['-p', tsConfigPath], {
          cwd: ROOT,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err) {
        const stdout = err && typeof err === 'object' && 'stdout' in err ? String(err.stdout || '') : '';
        const stderr = err && typeof err === 'object' && 'stderr' in err ? String(err.stderr || '') : '';
        throw new Error(
          `Typecheck failed for starter "${starter.name}":\n${stdout}\n${stderr}`.trim()
        );
      }

      console.log(`[${idx + 1}/${STARTERS.length}] Verified starter: starters/${starter.name}`);
    }

    console.log(`All ${STARTERS.length} standalone starter templates passed manifest & strict TypeScript checks!`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main();
