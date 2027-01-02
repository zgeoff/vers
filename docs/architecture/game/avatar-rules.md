# Avatar rules

A stage is one fight in an activity. The start fixes the version, build and encounter that decide
the fight and its pay. A refusal leaves the avatar where it was. Only a close can pay for a stage.

A rule change belongs with its tests and its section here. Run `bun run rules:record` and check each
change in the [shared chains](../../design/avatar-chain/rules-versions.md#the-shared-chains). Keep
released files intact and let the release assign the version. A new field or meaning in the core or
a record requires a higher `shape` and `PLAY_FORMAT`.

## open-stage

A start at a revealed node costs the activity's start time. The node must be the origin, a cleared
node or a neighbour of a cleared node. A start over an open stage leaves that stage unpaid. Both
starts count, so the next fight gets its own seed.

A start names the item in each slot. The build takes the avatar's own lines from the content at its
level, then those of each slot in the content's order, and the skill that the avatar chose. An empty
slot gives the lines that the content sets for it, such as the starting weapon's. A skill that the
content no longer has gives the content's first skill. The build then holds until the stage closes.

An item whose slot is gone, or no longer takes its class, gives no lines, and the start takes it
off. The `helmet-and-two-rings` chain covers slots that only the content names, and
`freed-by-a-start` covers the slots that the content took away.

The rule refuses an unknown activity, an item whose fact is missing, and more than 20 marks. Marks
must have distinct names in ascending order. It also refuses a build, a starting life or an item
that differs from the avatar's, even when the other item has the same lines. The `win`,
`start-over`, `unreachable-node`, `gear` and `gear-differs` chains cover these starts.

At a break, `next` opens the run's next stage in place of a start. It costs the same time and builds
the avatar again, with full life. It counts no new start of the node. The `run-won` and
`gear-at-a-break` chains cover it, and `start-at-a-break`, `next-with-no-break`,
`next-with-no-break-in-gear` and `next-stage-gone` cover the refusals.

## close-stage

The stage must still be open under the version that started it. A win of the run's last stage clears
the node, and a win of any other leaves the run at a break. Closing removes the stage, so another
close cannot pay it again. The `first-stage-won`, `second-stage-lost` and `second-stage-left` chains
cover a run of several stages.

The charge stops at the actual end, even when the claim goes past it. If the fight is still running,
only a leave can close it, and the charge stops when the player left. The `win`, `defeat`,
`left-before-a-wave`, `left-after-a-wave` and `left-within-a-wave` chains cover these outcomes, and
the `arrivals` chains cover them where wolves keep arriving.

## end-run

The player gives up a run at its break. The next start begins at the first stage. Giving up costs no
time, and each stage already won stays paid. The `run-ended` chain covers it, and
`end-with-no-break` covers the refusal.

## wear

A choice puts an item in a slot, or empties the slot, from the next start on. It costs no time and
pays nothing. The content lists the classes that each slot takes, and the rule refuses any other
class there. The item's class and lines come from its fact, so a content change never alters an
item. Wearing an item in a second slot empties its first one. A choice takes off every item whose
slot is gone. While a stage is open, the rule refuses a choice under any version but the stage's.
The `gear-during-a-fight`, `gear-taken-off`, `wear-moved-class`, `freed-by-a-choice` and
`taken-out-of-a-lost-slot` chains cover the change. The `wear-wrong-slot`, `wear-lost-slot`,
`wear-not-revealed` and `choice-version-differs` chains cover the refusals.

## choose-skill

A choice sets the avatar's one skill from the next start on, at no cost and with no pay. The rule
refuses a skill that the content lacks, and another version than an open stage's. The
`gear-during-a-fight` chain covers the change, and `unknown-skill` and `choice-version-differs`
cover the refusals.

## pickStagePay

A win pays kill XP plus 25 XP for each point of difficulty. A defeat counts every kill, then
subtracts a tenth of the progress into the resulting level, rounded to the nearest whole XP. The
loss comes before the XP cap. At 999,999,999,995 XP, ten more from kills leave five XP into the
level. The loss rounds to one, and the cap limits the gain to five.

Leaving counts every kill up to that moment and costs no XP. The drops and the figures count the
same kills as the XP, whichever way the stage ends and whatever its kind of encounter.
