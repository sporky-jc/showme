# Playbook trial log

One line per pull request for the first 5 tasks on the work path
(`.claude/playbook.md`, section 7): size, what each audit found, anything
found after merge.

| Pull request | Size | Audit A (plan) | Audit B (mockup) | Audit C (code) | After merge |
|---|---|---|---|---|---|
| The way in, part 1: "Who's here?" (#355, merged) | Big | R1: 7 important, 4 nits, 1 older. R2: 4 important, 1 nit | R1: 5 important, 7 nits, 1 older. Restyle: 0 important, 4 nits, 4 older | Review: 2 important, 5 nits, 3 older. Accessibility: 0 important, 3 nits, 2 older | |
| The way in, part 2: the slip is a sign-in badge (#356, merged) | Big (one string in `backend/controllers`) | the same plan as part 1 | no screen layout change | Review: 0 important, 6 nits | |
| Grown-up number, 16a: the server part (#357, merged) | Big (`backend/controllers`) | R1: 7 important, 8 nits, 1 older. R2: 2 important, 6 nits | no screen in 16a | Security: 1 important (low), 2 nits, 1 older. Review: 1 important, 5 nits, 1 older. Scan: 0 findings | |
| Grown-up number, 16b: the screens (`family-16b-number-screens`) | Big | the 16a plan | R1: 3 important, 13 nits, 2 older | Review: 2 important, 6 nits, 1 older. Accessibility: 1 important, 3 nits, 3 older | |
