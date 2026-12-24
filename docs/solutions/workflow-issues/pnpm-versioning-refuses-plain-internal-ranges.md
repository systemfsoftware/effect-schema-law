---
title: "A plain semver range on a sibling package passes CI and stops the release"
date: 2026-12-23
category: workflow-issues
module: release
problem_type: workflow_issue
component: development_workflow
severity: medium
applies_when:
  - adding or editing a dependency on another package in this workspace
  - moving a repository onto pnpm versioning
tags: [pnpm, versioning, workspace-protocol, release]
---

# A plain semver range on a sibling package passes CI and stops the release

**Wrong assumption:** a green pull request means the version step will run. A sibling dependency written as `^x.y.z`,
including a peer dependency that sits beside a `workspace:` dev dependency, installs, builds and tests as usual. Pull
request CI never runs the version step, so nothing fails until Release runs on `main`.

**How to spot it:** the release pull request job fails with `ERR_PNPM_VERSIONING_INTERNAL_RANGE`.

**What would have caught it:** running `pnpm version -r --no-git-checks` on a throwaway checkout before changing the
versioning engine. Every dependency on a sibling needs the `workspace:` protocol; `workspace:^x.y.z` keeps the published
range as it was.
