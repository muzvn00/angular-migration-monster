# Linting: TSLint to angular-eslint

## TSLint

TSLint is deprecated. Angular CLI 12 and later do not set up linting in new projects, and the `@angular-devkit/build-angular:tslint` builder belongs to older CLIs. Keep TSLint working until the project reaches v12, then convert.

## Converting (on v12 or later)

The `convert-tslint-to-eslint` schematic ships in every `@angular-eslint/schematics` major from 12.x to 22.8.0.

```
<prefix> ng add @angular-eslint/schematics@<angular major>
<prefix> ng g @angular-eslint/schematics:convert-tslint-to-eslint <project>
```

Run the second command once per project. Then:

1. Remove `tslint.json`, `codelyzer` and `tslint` when no project uses them (own commit).
2. Run lint. New findings come from rule differences, not from a migration: record the count in the log and agree with the user whether to fix them now or turn the specific rules to warnings. Blanket `eslint-disable` comments are blocked by the gate.
3. The baseline lint result was TSLint; record in the log that the lint check changed tool at this point so later gates compare ESLint with ESLint (re-run `baseline.mjs --force --only lint` with the user's approval).

## Keeping angular-eslint current

angular-eslint majors follow Angular. Update it in the same command as core. Its maintainers ask for that, and 13 to 17 and 21.4 have a strict peer on `@angular/cli` that stops a core-only update:

```
<prefix> ng update @angular/core@<N> @angular/cli@<N> @angular-eslint/schematics@<N> --create-commits
```

Use `angular-eslint@<N>` instead when package.json has the `angular-eslint` package (v18 and later).

## ESLint 8, before the hop to v17

angular-eslint 17 declares `eslint ^7.20.0 || ^8.0.0`, but it depends on `@typescript-eslint/utils` 7, which needs ESLint 8.56 or later. With ESLint 7 the install succeeds and lint stops with `Cannot find module 'eslint/use-at-your-own-risk'`. On v16 move to `eslint@^8.57`, `@typescript-eslint/*@^7` and, when used, `eslint-config-prettier@^8` (its `prettier/@typescript-eslint` entry is gone: keep only `prettier`).

## ESLint 9, before the hop to v22

angular-eslint 22 needs ESLint 9 or 10 and typescript-eslint 8; angular-eslint 21.4 accepts ESLint 8.57, 9 and 10. So move ESLint on v21, in its own commit and with its own lint gate, not in the middle of the v22 hop.

- **Nx:** `nx g @nx/eslint:convert-to-flat-config` turns every `.eslintrc.json` into `eslint.config.mjs` and raises ESLint to 9 and typescript-eslint to 8. In a trial with Nx 22.7 it did not add the `angular-eslint` package that the new Angular config loads, and lint stopped in most projects with `Cannot find module 'angular-eslint'`: add it at the version of the other angular-eslint packages.
- **Angular CLI:** remove `@typescript-eslint/eslint-plugin-tslint`, install `eslint@9`, `@typescript-eslint/*@8`, `eslint-config-prettier@10` and the other plugins in one command, then run ESLint's own converter: `npx @eslint/migrate-config .eslintrc.json` (it needs the `.json` name). In a trial its result needed three corrections: add `files: ["**/*.ts"]`, or ESLint says that all files are ignored; replace formatting rules that typescript-eslint 8 removed, such as `@typescript-eslint/quotes`, with the ESLint or formatter one; and drop `--ext` and `-c` from the lint script.
- Prove that lint still reads the files: count them with `-f json`, or add a file with an error for a moment. A config that matches nothing can look green.
- The new shared configs switch on more rules, such as the template accessibility ones. Turn them off for the upgrade and offer them as a separate step.
- After a jump of several majors a stale copy in `node_modules/@typescript-eslint` can crash a rule (`Cannot read properties of undefined (reading 'type')`). Delete `node_modules` and install from the lockfile before looking further.
- Compare the list of failing projects with the last hop, not only the rule names: a linter that cannot start reports no rule at all.

Newer majors use ESLint flat config (`eslint.config.js`). UNVERIFIED: the exact angular-eslint major that made flat config the default; follow the migration the package ships and its changelog.

## Sources

- https://github.com/angular-eslint/angular-eslint
- https://github.com/angular-eslint/angular-eslint/issues/2807
- https://github.com/angular-eslint/angular-eslint/blob/main/CHANGELOG.md
- https://unpkg.com/@angular-eslint/schematics@12.7.0/dist/collection.json
- https://github.com/palantir/tslint
