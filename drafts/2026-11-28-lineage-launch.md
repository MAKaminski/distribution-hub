---
repo: lineage
date: 2026-11-28
status: draft (not posted)
facts_from: https://github.com/MAKaminski/lineage README, read 2026-11-28
---

# lineage — launch drafts

Every fact below comes from the lineage README. Edit freely; post by hand.

## Show HN (news.ycombinator.com/submit)

**Title:** Show HN: Lineage – git log --graph for research papers

**URL:** https://lineage-graph.vercel.app

**First comment:**

Paste an arXiv link and lineage shows the idea branches that merged into the paper, the people the lineage traces back to (blame), and how much of the paper each branch owns (stakes). You can also swap the host in an arXiv URL: arxiv.org/abs/… becomes lineage-graph.vercel.app/abs/….

There is no model on the request path. Each new paper is two Semantic Scholar calls: its references, then which references cite each other. A reference's parent is the most recent earlier reference it cites. Ownership is arithmetic: one point per paper, plus two for an influential citation and one for a methodology citation; a branch's stake is its share of the points.

Graphs are cached for 30 days. It runs on one free hosting tier with no database, at $0/day at expected traffic. There's a CLI too (`lineage paper map|blame|stakes`, all with `--json`).

Code: https://github.com/MAKaminski/lineage. Not affiliated with arXiv or Semantic Scholar.

## LinkedIn

I built lineage: git log --graph for research papers.

Paste an arXiv link and it shows the idea branches that merged into the paper, who the ideas trace back to, and how much of the paper each branch owns.

The tempting build was to have a model read the references and explain them. I didn't. Each paper is two API calls and some arithmetic. No model on the request path, no database, $0 a day at expected traffic.

If the answer is a rule, write the rule. Save the model for the step that needs judgment.

Try it: https://lineage-graph.vercel.app
Code: https://github.com/MAKaminski/lineage

## X (one post)

git log --graph, but for research papers.

Paste an arXiv link → see the idea branches that merged into it, who they trace back to, and each branch's share.

No model on the request path. 2 API calls per paper. $0/day.

https://lineage-graph.vercel.app

## r/MachineLearning (title must start with [P])

**Title:** [P] lineage: git log --graph for arXiv papers (who an idea traces back to, and each branch's share)

**Body:** use the Show HN first comment above. Check the subreddit's current self-promotion rules before posting.

## Other places worth trying

- Your GitHub profile already lists it first under Flagship work (done 2026-11-28).
- Add the topics `arxiv`, `research-papers`, `citation-graph`, `semantic-scholar` to the repo so it shows up in GitHub topic search. Do this at https://github.com/MAKaminski/lineage (gear icon next to About).
- The live link is already in the repo's About box.
