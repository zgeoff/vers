# Add a feature that players use

Put each feature in a module of its own, `modules/<name>`, with its rows and examples. Put its calls
in `libs/<name>-contract`, and its screen in `modules/game-client/src/<name>`. The kit,
`modules/feature`, checks callers, saves rows, applies [reports](./reports.md), wakes a row at a set
time and collects consent.

## Shape

```mermaid
flowchart LR
  P["the feature's screen"] -->|"a call"| K["the kit, in the features service"]
  G["game service"] -->|"reports"| K
  K -->|"player, input"| C["calls"]
  K -->|"report, rows"| O["onReport"]
  C -->|"rows"| D[("features.db")]
  O -->|"rows"| D
  C -->|"a batch"| L["ledger, in the game service"]
```

Add `"tags": ["online"]` to a feature's `package.json` when it needs other players, as the market
does. [A completely offline game](./offline-game.md) starts only untagged features. After you add a
feature, run `bun run walls --write` to add it to the [generated list](./walls.md#generated-lists).

## The shop, as a whole feature

The shop buys an item for gold. A player presses Sell, sees what leaves them and what they get, and
agrees. The shop owns nothing, so the item is burnt and the gold is new.

### Its calls

```ts
// libs/shop-contract. The shop's screen imports this, and none of the shop's other code
const offerSchema = z.object({ itemID: z.string(), base: z.string(), price: z.number() });

export const contract = {
  listOffers: oc
    .input(z.object({ afterID: z.string().nullable() }))
    .output(z.object({ offers: z.array(offerSchema), nextID: z.string().nullable() })),
  sell: oc.input(z.object({ itemID: z.string(), yes: consentSchema.nullable() })).output(
    z.union([
      ledgerAnswerSchema,
      z.object({ kind: z.literal('needs-yes'), ask: saleSchema }), // the item burnt, and the gold
      z.object({ kind: z.literal('not-wanted') }),
    ]),
  ),
};
```

| `sell` answers                    | When                                                        | The screen                                 |
| --------------------------------- | ----------------------------------------------------------- | ------------------------------------------ |
| `needs-yes`                       | The sale is unpaid and requires valid consent               | Shows the moves, and asks                  |
| `done`                            | The item is burnt and the gold paid                         | Shows what moved                           |
| `in-use`                          | A device may be fighting with the item                      | Says until when, or to take it off         |
| `refused`, such as `held`         | The [ledger's refusal](./ledger.md#what-the-ledger-answers) | Shows the shared sentence for that refusal |
| `refused` with `over-daily-limit` | The shop has paid out its gold for the day                  | Says that it buys again after midnight UTC |
| `not-wanted`                      | No such item, or a class that the shop has no price for     | Drops the item from the list               |
| `unknown`                         | Nobody knows yet if it went through. Any call can say this  | Sends the same call again                  |

### Its rules

```ts
// modules/shop, in src/index.ts
const prices: Readonly<Record<ItemClass, number>> = { 'body-armour': 15, sword: 20 };

// one row for each item that a price was shown for. The row's ID is the item's
const rowSchema = z.object({ price: z.number().int().positive() });
type ShopRow = z.infer<typeof rowSchema>;

export const createShop = ({ ledger }: FeatureDeps): Feature<'shop', ShopRow, typeof contract> => ({
  id: 'shop',
  contract,
  rowSchema,
  faucetPerDay: [{ name: 'gold', amount: 1_000_000 }],
  figures: [],
  calls: {
    listOffers: async (player, { afterID }) =>
      buildOffers(await player.goods.listGear(afterID), prices, player.rows),
    sell: async (player, { itemID, yes }) => {
      const completion = await player.readCompletion(itemID); // was this item sold already?
      if (completion.kind === 'completed') return completion.receipt;
      if (completion.kind !== 'absent') return completion; // no reply. Price nothing
      const previous = player.rows.read(itemID);
      if (yes === null && previous !== null) {
        const ask = buildSale(player.avatarID, itemID, previous.price);
        const result = await ledger.submit({ ...ask, consents: [] });
        if (result.kind !== 'refused' || result.why !== 'no-consent') return result;
        return { kind: 'needs-yes', ask };
      }
      if (yes === null) {
        const [item] = await ledger.readItems([itemID]);
        const price = item === undefined ? undefined : pickPrice(prices, item);
        if (price === undefined) return { kind: 'not-wanted' };
        player.rows.update(itemID, (saved) => saved ?? { price });
      }
      const shown = player.rows.read(itemID);
      if (shown === null) return { kind: 'not-wanted' };
      return submitWithYes(ledger, buildSale(player.avatarID, itemID, shown.price), yes);
    },
  },
});

function buildSale(avatarID: AvatarID, itemID: ItemID, price: number): Ask {
  const player: Party = { kind: 'avatar', avatarID };
  const gold: Count = { name: 'gold', amount: price };
  return {
    key: itemID, // an item is burnt once, so its own ID is the key
    moves: [
      { kind: 'burn', from: player, goods: { items: [itemID], counts: [] } },
      {
        kind: 'give',
        from: { kind: 'faucet', reason: `bought ${itemID}` },
        to: player,
        goods: { items: [], counts: [gold] },
      },
    ],
  };
}
```

- Price an item by its class, and pay more for a rarer one.
- The shop can pay all players together up to 1,000,000 gold a day.
- List priced, free items at the saved offer or, for a first sale, the current price. On a full
  page, return the last item ID read as `nextID`. Otherwise return null.
- Keep the first confirmation price per avatar and item across tabs and price changes. Retry with
  the same yes. The ledger rechecks refusals and returns the recorded answer for a completed sale.

The shop looks for a finished sale before it reads the offer. A sale that went through therefore
answers `done` again, even when a restore has lost its offer.

### Its screen

- List each offer as the stash shows the item, with its rarity, its lines, its mark and its price.
  Read the offers again each time that the player's goods change.
- Above the offers, show how much gold the player has.
- Refuse an item that the avatar wears or keeps ready offline before you call `sell`, and say how to
  free it. The ledger refuses it too, but only once the player has agreed.
- When no reply to a sale comes, offer the player a button that calls `sell` again for the same
  item, even when the item has left the list. For a sale that went through, `sell` answers `done`
  again. For one that didn't, `payWithYes` asks the player again, at the saved price. Never infer a
  sale from a missing item.
- Say for each refusal what the player still has and what to do next.

```ts
// modules/game-client/src/shop
export const screen: FeatureScreen = { title: 'Shop', Icon: Icon.Market, Page: ShopPage };

// in ShopPage. `shop` calls the feature for the avatar that is open
const shop = useFeature('shop', contract);
const { payWithYes } = useScreen();

// once the player presses Sell
const answer = await payWithYes((yes) => shop.sell({ itemID, yes }));
// → a PayAnswer other than 'needs-yes', or { kind: 'not-wanted' }, or { kind: 'cancelled' }
```

In an online game the page needs a connection, and without one it says why it is off.

## Contracts of the kit

### A feature

```ts
// modules/feature
interface FeatureDeps {
  readonly ledger: FeatureLedger; // the ledger design's, bound to the feature's folder
  readonly clock: Clock;
  readonly readItemContent: () => Promise<ItemContent>; // the live items and recipes
}

// what a feature tagged `online` is made with
interface OnlineDeps extends FeatureDeps {
  // the avatar that has this name now, in upper or lower case
  readonly readAvatarID: (name: string) => Promise<AvatarAnswer | Unknown>;
}

interface Feature<ID extends string, Row, Contract extends FeatureContract> {
  readonly id: ID; // its folder's name, for good. Batches and holds are stored under it
  readonly contract: Contract;
  readonly rowSchema: RowSchema<Row>; // checks a row each time that it is read
  // the most that it makes of each counted thing in a day. [] makes none
  readonly faucetPerDay: ReadonlyArray<Count>;
  readonly figures: ReadonlyArray<`${ID}/${string}`>; // each figure that it reports
  // the kit commits the effects once, even on retry. The handler never waits or pays
  readonly onReport?: (report: Report, avatar: ReportedAvatar<Row, ID>) => undefined;
  readonly calls: {
    readonly [Name in keyof Contract]: (
      player: CallingAvatar<Row>,
      input: InputOf<Contract[Name]>,
    ) => Promise<OutputOf<Contract[Name]>>;
  };
}

// an avatar of the player who called. A call's input never names the caller
interface CallingAvatar<Row> {
  readonly avatarID: AvatarID;
  // the answer that a finished batch got, by its key
  readonly readCompletion: (key: string) => Promise<Completion>;
  readonly rows: AvatarRows<Row>;
  readonly goods: AvatarLedger; // the ledger design's: what this avatar has, and nobody else
}

interface ReportedAvatar<Row, ID extends string> {
  readonly rows: AvatarRows<Row>; // saved with the note that this report was read
  readonly sendReport: (figures: ReadonlyArray<OwnFigure<ID>>) => void; // the reports design's
}
```

A call reads its caller's rows and goods. A report handler gets the reported avatar's rows. Use the
feature's ledger to move goods, read the feature's own holds and look up items by ID.

### Shared rows

A feature tagged `online` gets `shared: AvatarRows<Row>` in its calls, beside its caller's own
`rows`. Write such a feature as an `OnlineFeature`, because a `Feature` has no `shared` to read.
Shared rows belong to one feature across all avatars, apart from each avatar's own. A report handler
gets no shared rows.

- The market lists its open listings from its holds, and only an avatar in the trade economy can
  list or buy. When a listing sells or runs out, the seller reads what happened the next time they
  open the market.
- An avatar is in one guild. A player invites an avatar by name, and the kit finds the avatar with
  that name. The invitation waits on that avatar's Guild screen, and each member sees the list of
  members and who leads. One shared row holds the whole guild, and a call checks that the player may
  act and changes the row in one `update`. No goods move, so an avatar in either economy can join.

### Work at a set time

A row can name a time at which its feature must act, such as when a listing runs out:

```ts
// modules/feature
interface SetTime {
  readonly dueAtMs: number; // a last argument of `update`. Left out, the row has no time
}

interface Feature<ID extends string, Row, Contract extends FeatureContract> {
  // …the fields above
  // the kit hands over each due row, and again a minute later until its time is cleared
  readonly onDue?: (id: string, row: Row, owner: DueAvatar<Row>) => Promise<void>;
}
interface DueAvatar<Row> {
  readonly avatarID: AvatarID | null; // null for a shared row
  readonly rows: AvatarRows<Row>; // those that the due row is among
}
```

- The kit has one loop for every feature, and starts it with its other loops. The loop takes the
  kit's `Clock`, so a test moves time by hand.
- In `onDue`, end what ran out, such as by releasing the listing's hold, and then clear the time.
  Make it harmless to do twice. `updateAll` keeps each row's time.
- A handler that throws holds up no other row, and an agent is told.
- Check the time in the call that sells, too. A listing that has run out can then never sell, even
  while the loop is slow or stopped. A restart catches up. A purchase that passed the check just
  before the time still goes through.

### The list and the link

```ts
// modules/feature
declare function listFeature<const ID extends string, Row, Contract extends FeatureContract>(
  folder: ID,
  create: (deps: FeatureDeps) => Feature<NoInfer<ID>, Row, Contract>,
): ListedFeature; // the generated list calls it for each folder, and `listOnlineFeature` for an `online` one

// what the service and a completely offline game call
interface FeatureCalls {
  readonly call: (player: Player, sent: FeatureCall) => Promise<FeatureAnswer>;
}

// libs/feature-contract
interface FeatureCall {
  readonly feature: string;
  readonly name: string;
  readonly avatarID: AvatarID;
  readonly input: Json; // checked against the contract before the feature sees it
}

type FeatureAnswer =
  | { readonly kind: 'answered'; readonly answer: Json }
  | { readonly kind: 'bad-input' | 'no-such-avatar' | 'no-such-call' }
  | { readonly kind: 'unknown' }; // the game didn't answer. Send the same call again
```

A `FeatureContract` is an object of oRPC procedures, each with a zod schema for its input and its
output. `InputOf` is what a call's handler gets, and `OutputOf` is what it may answer. `RowSchema`
is a zod schema. `Player` is [the account that the link found](./delivery.md#who-is-calling). Only
the kit looks inside a `ListedFeature`.

### Rows

```ts
// modules/feature. The rows of one feature and one avatar. Every call finishes at once
interface AvatarRows<Row> {
  readonly read: (id: string) => Row | null;
  readonly list: (afterID: string | null) => ReadonlyArray<{ id: string; row: Row }>; // 500 at most, by ID
  // `change` gets the row as it is now. Null in means there is none, and null out removes it
  readonly update: (id: string, change: (row: Row | null) => Row | null, at?: SetTime) => void;
  readonly updateAll: (change: (row: Row, id: string) => Row | null) => undefined; // in one transaction
}
```

```sql
-- features.db. Only the kit reads or writes it
CREATE TABLE feature_rows (feature TEXT NOT NULL, avatar_id TEXT NOT NULL, id TEXT NOT NULL,
  row TEXT NOT NULL, due_at_ms INTEGER, PRIMARY KEY (feature, avatar_id, id)) STRICT;
```

Only the kit writes SQL or migrations. Keep shared rows separate from every avatar's private rows,
even when their IDs match.

### Asking for a yes, and the screen's side

```ts
// modules/feature. Each call that takes goods from its player ends with this
declare function submitWithYes(
  ledger: FeatureLedger,
  ask: Ask,
  yes: Consent | null,
): Promise<PayAnswer>;

type PayAnswer = LedgerAnswer | { readonly kind: 'needs-yes'; readonly ask: Ask };

// libs/ledger-contract, beside the zod schemas of the ledger's Move and LedgerAnswer
type Ask = Omit<Batch, 'consents'>; // the key and the moves, which the player is shown and signs

// modules/game-client
// useScreen gives it, beside the open avatar's ID and whether the device is connected
type PayWithYes = <Answer extends { readonly kind: string }>(
  call: (yes: Consent | null) => Promise<Answer>, // FeatureClient adds 'unknown' to each answer
) => Promise<Exclude<Answer, { readonly kind: 'needs-yes' }> | { readonly kind: 'cancelled' }>;
declare function useFeature<Contract extends FeatureContract>(
  feature: string,
  contract: Contract,
): FeatureClient<Contract>;
interface FeatureScreen {
  readonly title: string; // its button in the menu reads this, beside the icon, and so does its page
  readonly Icon: ComponentType<{ className?: string }>;
  readonly Page: ComponentType;
}
```

- The game gives each screen of the [generated list](./walls.md#generated-lists) a button in the
  menu and a page at `/<name>`, such as `/play/shop`.

- `submitWithYes` answers `needs-yes` when `yes` is null, and when the ledger refuses with
  `no-consent`. It submits otherwise, and gives the ledger's answer.
- During render, call `useScreen`. The game client fills it, with a `payWithYes` that asks for each
  yes through [the device's port](./device.md#the-interface).
- `payWithYes` calls with null first. On `needs-yes`, it asks the player, with what leaves the
  avatar and what comes, each by name. The names of other players and of their items come from
  [the game](./delivery.md#what-the-device-reads), never from the feature, and the player can't
  agree before they arrive. Once they agree, [accounts](./accounts.md) signs the moves for
  `feature`, and `payWithYes` calls again with the yes. Offline, it asks the same, and the signer
  agrees at once. A player who leaves the page doesn't agree.
- `payWithYes` asks twice at most for one press. After that, it shows a fault, because a yes that
  was just signed can't be refused twice.
- When a call answers `done`, `useFeature` has the device [ask for news](./device.md#playing). Each
  fight that starts once that news is saved names a mark that the call gave.
- On `unknown`, `payWithYes` sends the same yes after 1, 2 and 4 seconds. It then tells the player
  that the answer isn't known yet.
- Give the call's input a field named `yes`. A runner of examples and [`bun verify`](./verify.md)
  leave it out of what they are told to send, and fill it in the same way.

## Constraints

**A call:**

- The kit answers `no-such-avatar` when
  [the account doesn't own that avatar](./service-calls.md#constraints), before the feature runs.
- The kit checks the input and the output against the contract. A wrong output is a bug, so the call
  throws.
- When a read of the ledger gets no reply, the kit answers `unknown`. `useFeature` hands that on,
  and throws on every other answer that isn't `answered`, so the page's error screen shows.
- A call that waits, such as for the ledger, reads its rows again afterwards. `update` always gets
  the row as it is now.
- Pay first, then save the note that it was paid. Use a key that a second try makes again, such as
  the quest's ID with the avatar's.

**Rows:**

- An ID has 1 to 200 characters. A row has at most 16 KB of JSON.
- Outside `onReport`, each `update` or `updateAll` is one saved transaction.
- When you change a row's shape, [wipe](./switch.md#wiping-saved-avatars).
- A row that `rowSchema` refuses makes the call or the report throw. The kit never drops it.

**What a feature makes:**

- `bun run walls --write` calls each `create` function with stand-ins, reads `faucetPerDay` and
  `figures`, and writes the `faucets` list. The game starts with that list, as
  [`limits`](./services.md#starting-and-stopping), and loads no feature's code.
- A `create` function reads and writes nothing when it is called.

**Faults:**

- A call that throws is logged with the feature, the call and the avatar, and stops nothing else.
- A feature that never returns gets the service [killed](./services.md#constraints), and an agent is
  told each time. The kit builds nothing more for it.

**Metrics:** count calls by feature, call and answer's `kind`, and time them.

## Remove a feature

1. Run `bun run walls --delete <name>`. It removes the feature from a copy of the repo, and runs
   every check there. Expect: no error.
2. Run `bun run walls --delete <name> --apply`. It deletes the feature's folders from your working
   copy, and every module that joins the feature to another. Expect: the folders that went, and each
   content line that names the feature.
3. Edit those content lines, then follow [Wiping saved avatars](./switch.md#wiping-saved-avatars).
4. Run `bun install`, then `bun run walls`.

Put everything that belongs to one feature in these places, so the command finds it:

- `modules/<name>`, `libs/<name>-contract` and `modules/game-client/src/<name>`;
- `adapters/<name>-<system>`, for an adapter that fills a port of `modules/<name>`;
- `testing/<name>-suite/`, for its simulator tests;
- `testing/device-suite/e2e/<name>/`, for its browser tests.

Put an effect's browser tests in `testing/device-suite/e2e/effect-<name>/`, beside its
`modules/effect-<name>`. The same command finds both.

Step 2 also adds 1 to the name's count in the generated `removals` list. When the kit opens a file
that has seen fewer removals of a name, it deletes that name's rows and its cursor together, before
any feature starts. A new feature can therefore take the name, even in the same change. Remove the
old feature with step 2 first, because replacing its code in place counts no removal and leaves its
rows. Start the new feature's batch keys with a prefix that no feature of that name has used,
because the ledger keeps each batch's key for good.

At startup and hourly, the kit opens the ledger of each name in `removals` that has no feature, and
releases every open hold, because a restored game can bring a released hold back. When a new feature
has taken the name, the kit releases the old holds once. It answers each of that feature's calls
with `unknown` until the old holds are gone. Use a stable cleanup key per hold. On failure, resume
from the open holds next pass. Keep reports until all remaining readers pass them.

Give each hold a set time at which the feature releases it, so a deleted owner's holds end too. When
the ledger returns `hold-ended`, write in the feature's row that it ended, or remove the row. In a
feature that holds items, also release each hold whose terms
[a restore emptied](./ledger.md#constraints), and tell the owner to list the item again.

## Tests

| Case                                                                | What must hold                                               |
| ------------------------------------------------------------------- | ------------------------------------------------------------ |
| The shop buys a drop, online and offline                            | One item is burnt, its price is paid, and the rows are equal |
| A sale reply is lost. A second tab asks after a price change        | Retry returns the first answer without paying again          |
| A yes for another item, another price or another feature            | `needs-yes`, and nothing moves                               |
| The day's gold runs out in the middle of two sales                  | The second is refused, and its item stays                    |
| The features service is killed before and after the ledger's answer | One sale, once the screen sends it again                     |
| A player names an avatar of another account                         | `no-such-avatar`, and the feature never ran                  |
| A new feature takes a removed one's name                            | Its first batch pays                                         |
| A row in an old shape                                               | The call throws, and changes nothing                         |
| A feature loops for ever on one report                              | Fights are paid, and an agent is told                        |
| Remove the market with an open hold. Lose the first release reply   | The hold ends and the seller can use the item again          |
| Buy a listing after its time, with the loop stopped                 | The sale is refused                                          |
| Move the clock past a listing's time, then restart the service      | The listing ends once, and the seller can wear the item      |

These must fail the type check: a feature that has another's ID, a call that its contract lacks, a
figure under another feature's name, `listGear` on `ledger`, an `onReport` that waits, and `shared`
or `readAvatarID` in a feature with no `online` tag.

## Designer's calls and assumptions

- Keep rows as JSON in one table. Ask for consent and pay through one call.
- **`onReport` never pays.** It would have to wait for the ledger, and a report could then be half
  read. A player claims instead.
- The shop prices and daily limit are placeholders.

## Accepted risks

- **A buggy feature can pay out up to its day's limit.** Each grant's reason is in the ledger, so an
  agent can find each one and take the gold back.
- **A feature that loops for ever stops every feature.** One that loops on a report does so at each
  start, until a release fixes or removes it. Players see that quests and trades wait, an agent is
  told, and nothing is lost. Fights go on.
- **A guild keeps a deleted avatar as a member.** When the deleted avatar led it, nobody can invite
  or hand over the lead. Its members can leave and create another guild.

## Builder decides

- The texts on the shop's page.

## Out of scope

- Which quests, crafts and trades the game has.
