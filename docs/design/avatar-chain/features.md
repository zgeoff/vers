# Add a feature that players use

Put features a player can use alone in `modules/solo` and the rest in `modules/online`. Keep each
feature's calls, rows and examples together. The kit, `@vers/feature`, checks callers, saves rows,
applies [reports](./reports.md) and collects consent.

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

Add the [feature files and screen](./walls.md#core-packages-and-feature-folders). Register the
workspace dependencies. Run `bun run walls --write`.

## The shop, as a whole feature

The shop buys an item for gold. A player presses Sell, sees what leaves them and what they get, and
agrees. The shop owns nothing, so the item is burnt and the gold is new.

### Its calls

```ts
// solo/shop, in src/contract.ts. Its screen imports this, and none of the shop's other code
const offerSchema = z.object({ itemID: z.string(), base: z.string(), price: z.number() });

export const contract = {
  listOffers: oc
    .input(z.object({ afterID: z.string().nullable() }))
    .output(z.object({ offers: z.array(offerSchema), nextID: z.string().nullable() })),
  sell: oc
    .input(z.object({ itemID: z.string(), yes: consentSchema.nullable() }))
    .output(z.union([payAnswerSchema, z.object({ kind: z.literal('not-wanted') })])),
};
```

| `sell` answers                    | When                                                        | The screen                                 |
| --------------------------------- | ----------------------------------------------------------- | ------------------------------------------ |
| `needs-yes`                       | The sale is unpaid and requires valid consent               | Shows the moves, and asks                  |
| `done`                            | The item is burnt and the gold paid                         | Shows what moved                           |
| `in-use`                          | A device may be fighting with the item                      | Says until when                            |
| `refused`, such as `held`         | The [ledger's refusal](./ledger.md#what-the-ledger-answers) | Shows the shared sentence for that refusal |
| `refused` with `over-daily-limit` | The shop has paid out its gold for the day                  | Says that it buys again after midnight UTC |
| `not-wanted`                      | No such item, or a class that the shop has no price for     | Drops the item from the list               |
| `unknown`                         | No reply came. The kit adds this to every call              | Sends the same call again                  |

### Its rules

```ts
// solo/shop, in src/index.ts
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
      // The restore check below must precede this offer path, even on a signed retry.
      const previous = player.rows.read(itemID);
      if (yes === null && previous !== null) {
        const ask = buildSale(player.avatarID, itemID, previous.price);
        const result = await ledger.submit({ ...ask, consents: [] });
        if (result.kind !== 'refused' || result.why !== 'no-consent') return result;
        return { kind: 'needs-yes', ask };
      }
      if (yes === null) {
        const [item] = await ledger.readItems([itemID]);
        const price = item === undefined ? undefined : prices[item.class];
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

- The shop can pay all players together up to 1,000,000 gold a day.
- List priced, free items at the saved offer or, for a first sale, the current price. On a full
  page, return the last item ID read as `nextID`. Otherwise return null.
- Keep the first confirmation price per avatar and item across tabs and price changes. Retry with
  the same yes. The ledger rechecks refusals and returns the recorded answer for a completed sale.

After a restore, `game.db` can retain a completed sale whose offer is missing from the older
`features.db`. Before pricing or retrying, recover the original completed batch or its result from
the ledger for this shop, calling avatar and item key. Return the recorded result only to that
avatar. A [repeat](./ledger.md#constraints) requires matching moves as well as the key. Never
reconstruct a completed sale at today's price. If completion is uncertain, keep the sale pending.
Only a confirmed absence of a completed batch allows the offer path above.

Take the recovery mechanism through [core review](./walls.md#clear-a-core-change) before building
the shop. The game's internal `readBatch` gives no feature access to sale receipts. Test a lost
reply followed by an older features copy and a changed price. Expect the original result, one burn
and one payment. Check that another avatar cannot retrieve the receipt.

### Its screen

- Save the first offer before asking for consent. If the player cancels, keep the saved price and
  request no signature. If a reply is lost, retry on the
  [shared schedule](#asking-for-a-yes-and-the-screens-side).
- Before submitting, remember the unresolved item ID and terms for this avatar within its account or
  offline save. Tabs with the same pending item use the same key. Keep the record in the retained
  harness across 8a restarts. On reload, call `sell` with that ID and a null yes. When the saved
  offer survives, rebuild the original batch from its price. The
  [ledger checks the key before consent](./ledger.md#constraints), so an empty consent list can
  recover a completed reply. A new burn still requires consent. Keep an unknown result pending.
  Never infer success from a missing item. If the session expires, wait for the player to sign back
  in to the same account. After restore refresh goods and reconcile outstanding offers before asking
  again. Never replay a completed sale automatically.
- On `done`, clear the pending sale and refresh goods. Otherwise require confirmation of the current
  terms before any fresh attempt. Test cancellation, exhausted retries and reopening after both a
  committed sale and a request that never arrived. Expect one payment even if a late request races
  the retry.

```ts
// apps/web/src/features/shop, in index.ts. The page is at /shop from the switch on
export const screen: FeatureScreen = { title: 'Shop', Page: ShopPage };

// in ShopPage. `shop` calls the feature for the avatar that is open
const shop = useFeature('shop', contract);
const { payWithYes } = useContext(ScreenContext);

// inside the Sell button's async click handler
const answer = await payWithYes('shop', (yes) => shop.sell({ itemID, yes }));
// → a PayAnswer other than 'needs-yes', or { kind: 'not-wanted' }, or { kind: 'cancelled' }
```

The page lists each offer with its price and a Sell button, and says so when there's nothing to
sell. It reads the list again after each answer. In an online game it needs a connection, and
without one it says why it is off.

## Contracts of the kit

### A feature

```ts
// solo/feature
interface FeatureDeps {
  readonly ledger: FeatureLedger; // the ledger design's, bound to the feature's folder
  readonly clock: Clock;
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
  readonly rows: AvatarRows<Row>;
  readonly goods: AvatarLedger; // the ledger design's: what this avatar has, and nobody else
}

interface ReportedAvatar<Row, ID extends string> {
  readonly rows: AvatarRows<Row>; // saved with the note that this report was read
  readonly sendReport: (figures: ReadonlyArray<OwnFigure<ID>>) => void; // the reports design's
}
```

A solo call reads its caller's rows and goods. A report handler gets the reported avatar's rows. Use
the feature's ledger to move goods, read the feature's own holds and look up items by ID.

### Shared rows online

Add `shared: AvatarRows<Row>` to the caller and report contexts for online features only. Scope it
to one feature across avatars, separate from private rows. Page by increasing ID until a page is
empty. Commit a handler's updates with its report cursor.

Steps 35 and 37 can build against this contract independently. Specify listings in `trading.md`
before step 34. In step 35, rebuild listings from open holds, including each hold's economy. Test
one sale among 1,000 buyers and one winner between a purchase and a withdrawal.

Define permissions in `guilds.md` before step 36. Reuse the interface for separate guild rows. Check
authority and change the roster in one update. Test the roster after reopening, declining an
invitation and transferring leadership. Check that the former leader loses authority.

### The list and the link

```ts
// solo/feature
declare function listFeature<const ID extends string, Row, Contract extends FeatureContract>(
  folder: ID,
  create: (deps: FeatureDeps) => Feature<NoInfer<ID>, Row, Contract>,
): ListedFeature; // the generated list calls it for each folder

// what the service's link and the offline page call
interface FeatureCalls {
  readonly call: (player: Player, sent: FeatureCall) => Promise<FeatureCallAnswer>;
}

interface FeatureCall {
  readonly feature: string;
  readonly name: string;
  readonly avatarID: AvatarID;
  readonly input: Json; // checked against the contract before the feature sees it
}

type FeatureCallAnswer =
  | Unknown // the game didn't answer. Send the same call again
  | { readonly kind: 'answered'; readonly answer: Json }
  | { readonly kind: 'bad-input' | 'no-such-avatar' | 'no-such-call' };
```

A `FeatureContract` is an object of oRPC procedures, each with a zod schema for its input and its
output. `InputOf` is what a call's handler gets, and `OutputOf` is what it may answer. `RowSchema`
is a zod schema. `Player` is [the account that the link found](./delivery.md#who-is-calling). Only
the kit looks inside a `ListedFeature`.

### Rows

```ts
// solo/feature. The rows of one feature and one avatar. Every call finishes at once
interface AvatarRows<Row> {
  readonly read: (id: string) => Row | null;
  readonly list: (afterID: string | null) => ReadonlyArray<{ id: string; row: Row }>; // 500 at most, by ID
  // `change` gets the row as it is now. Null in means there is none, and null out removes it
  readonly update: (id: string, change: (row: Row | null) => Row | null) => void;
  readonly updateAll: (change: (row: Row, id: string) => Row | null) => undefined; // in one transaction
}
```

```sql
-- features.db, in libs/features-tables. Only the kit reads or writes it
CREATE TABLE feature_rows (feature TEXT NOT NULL, avatar_id TEXT NOT NULL, id TEXT NOT NULL,
  row TEXT NOT NULL, PRIMARY KEY (feature, avatar_id, id)) STRICT;
```

Only the kit writes SQL or migrations. Keep shared rows separate from every avatar's private rows,
even when their IDs match.

### Asking for a yes, and the screen's side

```ts
// solo/feature. Each call that takes goods from its player ends with this
declare function submitWithYes(
  ledger: FeatureLedger,
  ask: Ask,
  yes: Consent | null,
): Promise<PayAnswer>;

type PayAnswer = LedgerAnswer | { readonly kind: 'needs-yes'; readonly ask: Ask };

// libs/ledger-contract, beside the zod schemas of the ledger's Move and LedgerAnswer
type Ask = Omit<Batch, 'consents'>; // the key and the moves, which the player is shown and signs

// apps/web/src/shared
// Callback supplied by the host through ScreenContext
type PayWithYes = <Answer extends { readonly kind: string }>(
  feature: string,
  call: (yes: Consent | null) => Promise<Answer>, // FeatureClient adds 'unknown' to each answer
) => Promise<Exclude<Answer, { readonly kind: 'needs-yes' }> | { readonly kind: 'cancelled' }>;
declare function useFeature<Contract extends FeatureContract>(
  feature: string,
  contract: Contract,
): FeatureClient<Contract>;
interface FeatureScreen {
  readonly title: string;
  readonly Page: () => unknown; // a React component
}
```

- `submitWithYes` answers `needs-yes` when `yes` is null, and when the ledger refuses with
  `no-consent`. It submits otherwise, and gives the ledger's answer.
- During render, read the [host provider](./web-app.md#from-a-sample-to-a-saved-fight) with React's
  `useContext`. Keep `ScreenContext` inside the shared screens. Each provider supplies a
  `payWithYes` callback bound to its own signer. The click handler calls that callback without
  reading context. Test both hosts together and check that each click reaches only its own signer.
- `payWithYes` calls with null first. On `needs-yes`, it shows the player the moves, and asks
  [accounts](./accounts.md) to sign them for `feature`. It then calls again with the yes. Offline,
  it shows the same moves, and the signer agrees at once.
- It asks twice at most for one press. After that, it shows a fault, because a yes that was just
  signed can't be refused twice.
- When a call answers `done`, `useFeature` has the device [ask for news](./device.md#playing), so
  that the next fight names a mark that the call gave.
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
- To change a row's shape, let `rowSchema` read the old shape and turn it into the new one, for as
  long as [a kept save](./sqlite.md#constraints) may hold it. While saves are disposable, a
  [wipe](./switch.md#wiping-saved-avatars) may be used in its place.
- A row that `rowSchema` refuses makes the call or the report throw. The kit never drops it.

**What a feature makes:**

- `bun run walls --write` calls each `create` function with stand-ins, reads `faucetPerDay` and
  `figures`, and writes the `faucets` list. The game service and the offline app's game worker start
  with that list, as [`limits`](./services.md#starting-and-stopping), and load no feature's code.
  The offline app's features worker loads the solo features.
- A `create` function reads and writes nothing when it is called.

**Faults:**

- A call that throws is logged with the feature, the call and the avatar, and stops nothing else.
- A feature that never returns gets the service [killed](./services.md#constraints), and an agent is
  told each time. The kit builds nothing more for it.

**Metrics:** count calls by feature, call and answer's `kind`, and time them.

## Remove a feature

1. Delete the feature's folder, screens, adapters, tests and content. Remove any joint folder that
   names it.
2. Remove the deleted packages from the manifests that register them. Refresh the lockfile with
   `bun install`.
3. Run `bun run walls --write`. Check that the feature and its screens disappear from the active
   lists. The name moves to `retired` beside `faucets`.

At startup and hourly, the kit opens each retired name's ledger to list and release its holds. Use a
stable cleanup key per hold. On failure, resume from the open holds next pass. After the last
release, delete that feature's rows and cursor together. Keep reports until all remaining readers
pass them. Never reuse retired names.

The kit releases a deleted owner's holds every hour. When the ledger returns `hold-ended`, remove
the feature's row. A feature that holds items also releases each hold whose terms
[a restore emptied](./ledger.md#constraints), and tells the owner to list it again.

## Tests

| Case                                                                | What must hold                                             |
| ------------------------------------------------------------------- | ---------------------------------------------------------- |
| The shop buys a drop, online and offline                            | One item is burnt, 20 gold is paid, and the rows are equal |
| A sale reply is lost. A second tab asks after a price change        | Retry returns the first answer without paying again        |
| A yes for another item, another price or another feature            | `needs-yes`, and nothing moves                             |
| The day's gold runs out in the middle of two sales                  | The second is refused, and its item stays                  |
| The features service is killed before and after the ledger's answer | One sale, once the screen sends it again                   |
| A player names an avatar of another account                         | `no-such-avatar`, and the feature never ran                |
| A row in an old shape                                               | It reads as the new one                                    |
| A feature loops for ever on one report                              | Fights are paid, and an agent is told                      |
| Remove the market with an open hold. Lose the first release reply   | The hold ends and the seller can use the item again        |

These must fail the type check: a feature that has another's ID, a call that its contract lacks, a
figure under another feature's name, `listGear` on `ledger`, and an `onReport` that waits.

## Build steps

1. **Serve calls.** Write the kit's types, rows, router and `submitWithYes`, on a planted feature.
   This comes with the folders and the walls, but for the ledger. Test the rows on SQLite in memory,
   until `libs/features-tables` comes with
   [the SQLite design's third step](./sqlite.md#build-steps).
2. **Add the shop,** with [reports](./reports.md#build-steps), when the online game first pays for a
   fight. Register its unrouted screen with the contract in step 8. Test it with stand-ins for the
   open avatar and the yes, and give it no route in the live web app before
   [the switch](./switch.md). Test the calls with a [test signer](./accounts.md). Give the shop an
   example. Plant an endless loop in a copy of the shop.
3. Run the same shop examples offline.
4. **Add shared rows for listings.** Release holds of retired features and deleted avatars with the
   first market listing.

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

## Builder decides

- The texts on the shop's page.

## Out of scope

- Work at a set time, such as a listing that runs out.
- Where the content of quests lives, which belongs to `content.md`, and the rest of the web app,
  which belongs to `web-app.md`.
