# Decision cards

A full card is for a choice that is costly to undo. It applies to advice and to each change that is not small. The table in [Explain in chat](../SKILL.md#explain-in-chat) says which form a choice gets. That section also has the short question, the risk bar and the list of small choices.

Before the card, do the [blind designs](design-checks.md#blind-designs). If the choice rests on a claim about safety or the order of data, also do the [safety test](design-checks.md#safety-test).

## The full card

The card compares the options before any advice. Use these rows in this sequence:

- **Name, cost to undo and question.**
- **For** and **Against:** the real benefits and costs of each option.
- **Now** and **In two years:** the effect at once and the effect later. Use a different time when it fits the project better.
- **Locked into:** what is hard to leave after the choice. Use neutral words, because a lock-in is not always bad.
- **Risks:** the risk map.
- **Designs:** only where the two blind designs differ, and what both assume. Do not say how many designs use an option. If they do not differ, write only what both assume.
- **Tested:** the result of the safety test or of another experiment, and each pair of operations that nobody tested. If a claim about safety or the order of data has no test, write `Not tested` and the reason.

Add a mix of the options as its own column when a mix works. Put the options in a neutral order. Without blind designs, write `Designs: not done`. Omit `Tested` when no claim needs a test. This example is made up:

```text
Cart store                                         costly to undo
Where does the cart of a buyer live?

              A  Browser         B  Server         A+B  Mix: browser,
                                                   server after sign-in
For           no account         same cart on      no account, then the
              needed             each device       same cart everywhere
Against       one device only    needs an account  two carts to join
Now           no new part        one new table     one new table
In two years  no data for        carts can go      carts can go
              reports            into reports      into reports
Locked into   the data form in   the cart table    the cart table and
              each browser       and accounts      the join rule

Risks         unlikely           likely
much harm     B: cart visible    -
              after sign-out
little harm   -                  A: cart lost with the browser data

Designs: one joins the carts at sign-in, one asks the buyer.
Both assume one cart for each buyer.
Tested in B: an item removed during a slower save of it stayed removed.
Not tested: two changes of one item at the same time.
What matters most to you here?
```

### The risk map

The risk map is plain text with two rows, `much harm` and `little harm`, and two columns, `unlikely` and `likely`. Each entry names the option and what goes wrong. Put `-` in an empty field. A plan page has the same map for the whole plan. There, an entry names the part in place of the option.

## Two steps

A technology, structure or stored-data choice that is costly to undo takes two steps.

**Step 1: compare.** Show the card without a recommendation. Ask what matters most to USER, not which option USER likes. The answers to pick are things that matter, such as “The same cart on each device” or “No account”. Give them in a neutral order, with no recommendation mark. Accept a free answer.
If USER already picks an option in step 1, record it as the answer. Then give the lines of step 2 for that option, and do not ask again.

**Step 2: advise.** Do this in the next round. Give these lines:

1. The recommendation, with the evidence and the reason from the answer of step 1. If the blind designs do not differ, say so here.
2. The strongest real case against it. If you find none, say so.
3. What would change the advice.
4. “Open this choice again when …”, with a concrete event.

Then ask for the choice. Put the recommended option first and mark it.

## One step

Another choice that is costly to undo, such as a public default, takes one step. Show the same card. End with the four lines of step 2, not with “What matters most to you here?”. The recommendation comes after the comparison. Then ask for the choice, with the recommended option first and marked.

## After the choice

Write the choice under `## Decisions` of [the plan page](plan-page.md#the-page). For advice, state it in chat.
