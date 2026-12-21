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

angular-eslint majors follow Angular. In each hop after core:

```
<prefix> ng update @angular-eslint/schematics@<N>
```

Newer majors use ESLint flat config (`eslint.config.js`). UNVERIFIED: the exact angular-eslint major that made flat config the default; follow the migration the package ships and its changelog.

## Sources

- https://github.com/angular-eslint/angular-eslint
- https://github.com/angular-eslint/angular-eslint/blob/main/CHANGELOG.md
- https://unpkg.com/@angular-eslint/schematics@12.7.0/dist/collection.json
- https://github.com/palantir/tslint
