# Budget: a limit on tokens and dollars

<PropellantMock class="doc-mock" />

**Budget** (called Propellant before 0.29) limits what the agents spend, in tokens or in dollars. This page is about tokens; dollars are on the [Cost](cost.md) page. gonogo counts input, cache-creation and output tokens (not cache reads: a token limit does not count them, and the meter says so; the dollar budgets do price them) from each Claude agent's transcript (`~/.claude/projects` or `$CLAUDE_CONFIG_DIR/projects`) after every turn and every 20 s in a long one. pi and opencode report each reply's usage with their hooks (gonogo's extension and plugin), counted the same way, once per reply.

- **Where:** for the room, the **Budget** chip in the status line of the full room (or its panel **BUDGET**); it says, for example, `Budget: $0 of $5 today`. For one agent, the fold **BUDGET** in the panel of the agent. In [Jump to](./patch-panel.md) the lines are `Budget: limits` and `Budget: prices`. In the [Simple room](./simple-room.md), **Set a limit** sets the dollars of a day for the room.
- **Windows:** 5 hours (rolling), day (24 h), week (7 days), month (30 days). The panel opens on the unit and the window that have a limit.
- Type limits as `2000000`, `500k` or `2M`. A comma or a point works as the decimal mark (`1,5M`), and groups of three digits are thousands (`2,000,000`). A fraction with no `k` or `M` is refused. **OFF** removes the limit. The bar turns saffron at 80 %.
- At a limit [Auto-stop](./redline.md) stops that agent (agent limit) or every agent whose spending is counted (room limit) at the end of the turn or tool call. Resume while over allows one more turn.
- `PUT /api/propellant` `{"room": {"day": 2000000}, "agents": {"ana": {"5h": 500000}}}`; `{}` for a scope clears its limits.
- Dollars, prices and what each agent cost: [Cost](cost.md).
