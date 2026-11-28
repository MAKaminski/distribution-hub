---
title: Built a research-lineage graph with no model on the request path
date: 2026-11-28
tags: [graphs, cost, research]
repo: lineage
summary: Paste an arXiv link, get the idea branches that merged into the paper. Two API calls, plain arithmetic, $0 a day.
---

[lineage](https://github.com/MAKaminski/lineage) is `git log --graph` for research papers. Paste an arXiv link and it shows the idea branches that merged into the paper, the people the lineage traces back to, and how much of the paper each branch owns.

The obvious build was to ask a model to read the references and explain them. I didn't. Each new paper costs two Semantic Scholar calls: its references, then which of those references cite each other. Every reference's parent is the most recent earlier reference it cites.

Ownership is arithmetic. A branch scores one point per paper, plus two for an influential citation and one for a methodology citation. Its stake is its share of the total.

Graphs are cached for 30 days, so a popular paper is computed once. It runs on one free hosting tier with no database, at $0 a day at expected traffic.

The lesson I keep relearning: if the answer is a rule, write the rule. Save the model for the step that needs judgment.

[Try it live](https://lineage-graph.vercel.app).
