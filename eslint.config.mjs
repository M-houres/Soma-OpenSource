import { defineConfig } from 'eslint/config'
import tseslint from '@electron-toolkit/eslint-config-ts'
import eslintConfigPrettier from '@electron-toolkit/eslint-config-prettier'
import eslintPluginReact from 'eslint-plugin-react'
import eslintPluginReactHooks from 'eslint-plugin-react-hooks'
import eslintPluginReactRefresh from 'eslint-plugin-react-refresh'

const typescriptRulesOff = Object.fromEntries(
  Object.keys(tseslint.plugin.rules).map((rule) => [`@typescript-eslint/${rule}`, 'off'])
)

export default defineConfig(
  {
    ignores: [
      '**/node_modules',
      '**/dist',
      '**/out',
      // Local package caches and generated scratch trees are not repository source.
      '**/.pnpm-store/**',
      '**/tmp/**',
      // Frozen investigation evidence is not maintained source, matching the Vitest boundary.
      'docs/internal/**',
      // Release and screenshot evidence contains historical fixtures and generated scripts. They
      // are audited as artifacts, not maintained application source.
      'docs/evidence/**',
      // Packaged e2e build output (electron-builder --dir into dist-e2e-*); bundled JS, not source.
      '**/dist-e2e-*',
      '**/.artifacts/**',
      '**/test-results/**',
      // Git worktrees hold full source copies; don't lint duplicate source from either supported root.
      '**/.claude/**',
      '**/.worktree/**',
      // Codex worktrees (same duplicate-source rationale as .claude/.worktree) and local SDD scratch.
      '**/.codex/**',
      '**/.scratch/**',
      // Local subagent scratch (ledgers, briefs, ad-hoc demo scripts) — never shipped.
      '**/.superpowers/**',
      // Local import/investigation scratch (gitignored /work/) contains thousands of one-off
      // scripts and extracted packages; linting it drowns real findings without protecting source.
      '**/work/**',
      // Keep official shadcn registry output unmodified; local adaptations live in wrappers.
      'src/renderer/src/components/ui/message-scroller.tsx',
      // Keep the pinned native helper sources auditable against their provenance.
      'packages/notebook-network-sandbox/vendor/**'
    ]
  },
  tseslint.configs.recommended,
  eslintPluginReact.configs.flat.recommended,
  eslintPluginReact.configs.flat['jsx-runtime'],
  {
    // Plain JavaScript cannot carry TypeScript return annotations. Keep the core correctness
    // rules, but do not ask tseslint to type-check JavaScript scripts and fixtures.
    files: ['**/*.{js,mjs,cjs}'],
    rules: typescriptRulesOff
  },
  {
    // Test doubles frequently return inline factories where inference is clearer than annotations.
    files: [
      '**/*.{test,spec}.{ts,tsx}',
      'e2e/**/*.{ts,tsx}',
      'test/**/*.{ts,tsx}',
      'scripts/**/*.test.ts'
    ],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off'
    }
  },
  {
    // These inputs deliberately strip C0 controls before they cross IPC or file-system boundaries.
    files: [
      'packages/connector-builtins/src/genes-biodbnet.ts',
      'src/main/connectors/research-browser-policy.ts',
      'src/main/soma-cases/case-deep-link-delivery.ts',
      'src/main/soma-cases/case-file-access.ts',
      'src/shared/soma-resource-lock.ts'
    ],
    rules: {
      'no-control-regex': 'off'
    }
  },
  {
    // These panels intentionally synchronize prop/clock inputs during render or commit, and the
    // activity chrome exports its design tokens beside the component for shared use.
    files: [
      'src/renderer/src/pages/soma/SomaAccountCenter.tsx',
      'src/renderer/src/pages/soma/SomaActivityCenterDialog.tsx',
      'src/renderer/src/pages/soma/SomaActivityPanelChrome.tsx',
      'src/renderer/src/pages/soma/SomaPaymentOrderPanel.tsx',
      'src/renderer/src/pages/soma/SomaRedemptionCodeDialog.tsx',
      'src/renderer/src/pages/soma/SomaShareRewardPanel.tsx'
    ],
    rules: {
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
      'react-refresh/only-export-components': 'off'
    }
  },
  {
    // Theme persistence is intentionally best-effort before the application bundle loads.
    files: ['website/assets/theme-init.js'],
    rules: {
      'no-empty': 'off'
    }
  },
  {
    settings: {
      react: {
        version: 'detect'
      }
    }
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': eslintPluginReactHooks,
      'react-refresh': eslintPluginReactRefresh
    },
    rules: {
      ...eslintPluginReactHooks.configs.recommended.rules,
      ...eslintPluginReactRefresh.configs.vite.rules
    }
  },
  {
    // The pinned runtime intentionally matches C0 controls before logging protocol violations.
    files: ['packages/notebook-network-sandbox/runtime/src/gateway/violation-log.ts'],
    rules: {
      'no-control-regex': 'off'
    }
  },
  {
    files: ['resources/notebook/*.js', 'resources/find-overlay/*.js'],
    rules: typescriptRulesOff
  },
  {
    files: ['website/**/*.{js,mjs}'],
    rules: typescriptRulesOff
  },
  {
    // The isolated operations console is dependency-free browser JavaScript; TypeScript-only
    // annotations do not apply, while `node --check` and the Ops build validate its syntax.
    files: ['services/soma-ops/admin/**/*.js'],
    rules: typescriptRulesOff
  },
  {
    // This executable JavaScript fixture cannot use TypeScript return annotations.
    files: ['e2e/fixtures/soma-m3-research.mjs'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off' }
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ]
    }
  },
  {
    files: ['**/*.{test,spec}.{ts,tsx}', 'services/soma-ops/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-empty-function': 'off'
    }
  },
  {
    // These panels intentionally synchronize prop/clock inputs during render or commit, and the
    // activity chrome exports its design tokens beside the component for shared use. This block
    // must follow the broad TypeScript block above, which re-enables the upstream rules.
    files: [
      'src/renderer/src/pages/soma/SomaAccountCenter.tsx',
      'src/renderer/src/pages/soma/SomaActivityCenterDialog.tsx',
      'src/renderer/src/pages/soma/SomaActivityPanelChrome.tsx',
      'src/renderer/src/pages/soma/SomaPaymentOrderPanel.tsx',
      'src/renderer/src/pages/soma/SomaRedemptionCodeDialog.tsx',
      'src/renderer/src/pages/soma/SomaShareRewardPanel.tsx'
    ],
    rules: {
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
      'react-refresh/only-export-components': 'off'
    }
  },
  eslintConfigPrettier
)
