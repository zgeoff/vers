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

A start names the item in each slot. The build takes the lines of the avatar's level, its weapon and
its armour, in that order, and the skill that the avatar chose. An empty weapon slot gives the
starting weapon's lines. A skill that the content no longer has gives the content's first skill. The
build then holds until the stage closes.

The rule refuses an unknown activity, an item whose fact is missing, and more than 20 marks. Marks
must have distinct names in ascending order. It also refuses a build, a starting life or an item
that differs from the avatar's, even when the other item has the same lines. The `win`,
`start-over`, `unreachable-node`, `gear` and `gear-differs` chains cover these starts.

## close-stage

The stage must still be open under the version that started it. A win clears the node. Closing
removes the stage, so another close cannot pay it again.

The charge stops at the actual end, even when the claim goes past it. If the fight is still running,
only a leave can close it, and the charge stops when the player left. The `win`, `defeat`,
`left-before-a-wave`, `left-after-a-wave` and `left-within-a-wave` chains cover these outcomes, and
the `arrivals` chains cover them where wolves keep arriving.

## wear

A choice puts an item in a slot, or empties the slot, from the next start on. It costs no time and
pays nothing. The content maps each class of item to one slot, and the rule refuses any other slot.
The item's class and lines come from its fact, so a content change never alters an item. When
content moves a class to another slot, wearing the item there empties its old slot. While a stage is
open, the rule refuses a choice under any version but the stage's. The `gear-during-a-fight`,
`gear-taken-off` and `wear-moved-class` chains cover the change, and `wear-wrong-slot`,
`wear-not-revealed` and `choice-version-differs` cover the refusals.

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
