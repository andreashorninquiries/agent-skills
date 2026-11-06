---
name: prompt-claude
description: Apply Anthropic's official prompting best practices when writing or improving prompts for Claude, Claude Cowork, or Claude-powered apps. Use when the user wants to write, debug, or optimize a prompt, system prompt, or instruction set — including chain-of-thought, XML structuring, multishot examples, role prompts, reducing hallucinations, controlling output format, or long-context tips. Triggers include "write a prompt", "improve this prompt", "why isn't Claude doing X", "system prompt for", "prompt engineering", or "/prompt-claude".
---

# Prompting Claude — Best Practices

A complete reference synthesized from Anthropic's official prompting docs lives in `references/guide.md` (core philosophy, be clear & direct, multishot, chain-of-thought, XML tags, system/role prompts, prompt chaining, long context, extended thinking, reducing hallucinations, output consistency, format control).

## How to use it

1. **Read `references/guide.md`** and apply the relevant techniques — don't wing prompt advice from memory.
2. **Clarify the goal**: what task, what model, what does good output look like, what's failing now?
3. **Rewrite or build the prompt** using the applicable techniques, and briefly note *which* techniques you applied and why.
4. When the request is about API-level model choice, pricing, or SDK behavior rather than prompt wording, defer to the `claude-api` reference instead.
