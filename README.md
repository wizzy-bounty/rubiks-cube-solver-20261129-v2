# Two-Stage Cube Solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/wizzy-bounty/rubiks-cube-solver-20261129-v2/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/wizzy-bounty/rubiks-cube-solver-20261129-v2/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

A deterministic two-phase (Kociemba) Rubik's cube solver for the make.fun
bounty [rubiks-cube-solver-01-run-20261129](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129).
Node stdlib only: move and pruning tables are built at startup into typed
arrays, phase 2 finishes through a meet-in-the-middle backward table, and
the search runs on all three subgroup axes, keeping the shortest solution.
The search budget is counted in nodes, never wall-clock time, so two runs
on the same set write identical bytes.

Run locally against the kit practice set:

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```
