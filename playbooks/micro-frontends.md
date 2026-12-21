# Playbook: micro-frontends

For hosts and remotes using Module Federation or Native Federation (`suggestedPlaybook: micro-frontends`). Read `references/ecosystem/micro-frontends.md` first.

## Before Phase 3

1. List the fleet with the user: host, every remote, shared libraries, and who owns each repository.
2. Add the other repositories to `gate.config.json` `fleet` (relative paths on this machine) so the gate checks Angular versions match.
3. Agree on the release approach: all repositories ship each hop together. Mixed majors at runtime are not supported by shared singletons.
4. Check `shared` configuration: Angular packages and state libraries as singletons; recommend `strictVersion: true` (ask before changing).
5. Each repository gets its own `.migration/` and its own migration branch. This skill works in one repository per session unless the user asks otherwise; ask before editing another repository.

## Order per hop

1. Shared libraries (see `library-author.md`).
2. Remotes, one by one: update, gate, tag.
3. Host: update, gate, tag. Its gate fails if a fleet repository is still on the old version.
4. Integration check by a human: host with all remotes in one environment, console free of shared-module warnings.

## Federation package

Update `@angular-architects/module-federation` or `@angular-architects/native-federation` (or the Nx plugin) in each hop right after core and Material. Keep its major equal to Angular's; with Native Federation, keep host and remotes on the same Angular minor.

## Builder change

Moving from webpack Module Federation to Native Federation (esbuild) is a separate project across the whole fleet, after the target version is reached, with the user's approval.
