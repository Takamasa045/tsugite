---
name: tsugite
description: Plan, direct, revise individual shots, estimate incremental costs and export local videos with Tsugite v2, human checks and per-service credit limits.
---

# 継手 / Tsugite

Use `tsugite --help` for the current commands. Work in the user's video folder,
outside the tool repository. `tsugite.yaml` is the only project entry point.

1. `tsugite init my-video` creates a synthetic, offline sample.
2. In that folder, run `tsugite check --json` and `tsugite plan --no-review --json`.
3. Summarize the plan, duration, plugins and each service's credits separately.
4. Ask the user to run `tsugite plan`, tell them the printed confirmation URL, and wait while they open it and approve. Do not pass `--open` unless they ask.
5. `tsugite make --json` stops unless the current plan has been approved.
6. Ask the user to review clips in that same page. The configured zero-new-assets
   exception can pass clips automatically for the offline sample.
7. `tsugite export --json` creates `out/final.mp4`, pending final review.
8. Ask the user to watch the final preview and approve the final check.
9. Use `tsugite note "feedback"` for private observations. Leave rule promotion
   and clean confirmation to the user in the page.

For an existing-local-media edit, `plugin guide inspect` reads the actual clips
and writes sampled frames/audio. Open those frames and listen where relevant;
do not fabricate observations. Record the user's purpose, explicit caption/music
constraints and frame observations in `assets/guide-choice.json`, then use
`plugin guide select assets/guide-choice.json`. Three advisory choices are clean,
explain and rhythm. They add no automatic decoration. An explicitly configured
local private profile contributes curated notes and source hashes; never publish
its original prompts or media. Standalone installs require an explicit private
profile path; they do not search a user's home.

`plugin guide preview --seconds 3` prepares a separate opening project for the
local FFmpeg renderer; it does not render or approve. Run the ordinary plan,
make and export commands on the returned project with its human page checks.
Then `plugin guide review` decodes the real export and writes actual output
frames/audio. Open those files before recording output observations with
`plugin guide review assets/guide-review.json`. Missing visual/listening work
stays pending. Reported observations are not independent proof or final approval.
Other renderers need their own reviewed preview. The full project still needs
its own current plan and approvals. See [production guidance](../../docs/production-guidance.md).

Do not operate approval buttons for the user, edit approval/state files, forge
requests, or treat tool output as human approval. No CLI/MCP approval operation
exists. Unattended runs stop at the plan check and report what awaits review.
Changes to the plan, settings, inputs, plugin code or applied preferences require
a new plan and approval. Never retry an uncertain job automatically: its credit
reservation remains committed until its actual outcome is reconciled.

Budgets map service IDs to their own credit limits. Never convert, sum or transfer
unrelated service credits. A plugin manifest does not sandbox the plugin's code.
Review plugin licenses and code before installation. Live network/paid entries
require explicit private connections and a page-approved plan. `execution: mock` selects synthetic zero-cost service
mocks and the confirmation page labels them. Never describe mocks as vendor output.

The confirmation page prevents accidental operation. It cannot isolate an agent
running under the same OS account. Do not promise otherwise. Do not publish,
send material externally, change credentials, or spend credits without explicit
authorization. Preserve v1 production projects; `init --from-v1` copies supported
local media/trims/audio/plain captions and never imports approvals or credentials.
Native, animated and character constructs require explicit conversion.

For local sound/captions, specify source trims and audio tracks in tsugite.yaml.
SRT or inline captions use MP4 text tracks by default; `caption_mode: burn` needs
a libass-enabled FFmpeg. Optional Remotion needs its tested peers and an existing
browser, with runtime identity bound to the plan. No browser is downloaded.
Use `plugin analyze` for zero-credit local Whisper or Fast Edit proposals; never
treat a proposal or mock transcript as an applied/approved final edit.
Story structure can be discussed before media exists. `plugin story consult --request "..."`
needs no image, API key, FFmpeg, or confirmation-page approval, and it does not generate
or send anything. It reads the catalog shipped in this package and does not search a
parent repository. For a first pass use `--brief` to see timing, protected elements and
open questions. Explicit `--seconds` takes priority over a clear Japanese running time.
Check inferred details against the request. Use the full response for alternatives and
`--output` for the complete draft. Keep unknown song timing unknown. `plugin story check` validates ids,
durations and references only. `plugin story bind` stores the authored plan for the next
`plan` hash. A story change requires a new human plan check and lists shots to recheck.
It does not regenerate media or approve anything. See [story consult](../../docs/story-consult.ja.md).

Use `staging.intent` and `staging.stages` for framing, action, transitions and sound.
Keep the approved script and continuity references. For targeted edits, start with
`revise --changes edits.json` in the existing project. Each edit is an id and either a
replacement prompt or a local asset path. Show what changes, what stays, what will
regenerate, service costs and remaining limits. If blocked, resolve the item first.
Only apply an authorized edit with `--apply <previewId>`. A new plan needs fresh
human checks. With only a supplied cut list, use `revise --proposal file.json`
for a draft. Verify real files and prices on the owning machine before generation.
See [revision examples](../../docs/revision.ja.md).

Use `init --pack` / `init --template` for timing templates, `plugin knowledge` for
local guide snapshots, and `plugin skill --to` for explicit client installation.
Uncertain reservations may be reconciled only by the human's page action after
checking a normalized local receipt. Do not fabricate receipts or settle them for
the user. A new failed-job attempt requires a new reviewed plan.

For MCP clients, start `tsugite mcp` with cwd fixed to the video folder. Available
tools: check, status, plan, make, export, note, clean. The server uses the same
dispatcher as the CLI and cannot approve any check.
