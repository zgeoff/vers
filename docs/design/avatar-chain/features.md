# Add a feature that players use

A feature is one folder that adds something to the game, such as quests or a shop. The kit,
`@vers/feature`, does the work that every feature shares. It checks who is calling, stores rows,
hands over each [report](./reports.md) once, and asks the player before goods leave them. A feature
that a player could use alone goes in `modules/solo`, and any other in `modules/online`.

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
workspace dependencies and run `bun run walls --write`.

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
| `needs-yes`                       | No yes was sent, or the one sent no longer holds            | Shows the moves, and asks                  |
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
      buildOffers(await player.goods.listGear(afterID), prices),
    sell: async (player, { itemID, yes }) => {
      if (yes === null) {
        const [item] = await ledger.readItems([itemID]);
        const price = item === undefined ? undefined : prices[item.class];
        if (price === undefined) return { kind: 'not-wanted' };
        player.rows.update(itemID, () => ({ price })); // the yes is for this price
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

- The shop pays 20 gold for a sword and 15 for a body armour, whatever its affixes.
- All players together can sell for 1,000,000 gold in a day.
- `buildOffers` lists the player's `free` items of a class that has a price. `nextID` is the last ID
  that it read when `listGear` gave a full page, and null otherwise.
- A lost reply is safe. The screen sends the same yes, the row still holds the price it was given
  for, and the ledger gives its first answer.
- When the price in the code changes, a yes for the old price still works until it runs out, because
  the row holds the price that the player saw. The shop asks for a new yes only when no yes was
  sent, or the one sent no longer holds.

### Its screen

```ts
// apps/web/src/features/shop, in index.ts. The page is at /shop from the switch on
export const screen: FeatureScreen = { title: 'Shop', Page: ShopPage };

// in ShopPage. `shop` calls the feature for the avatar that is open
const shop = useFeature('shop', contract);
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
  // one report, once. It never waits, and it can't pay: let the player claim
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

A solo feature reads rows and goods only for its caller or the avatar in a report. The feature's
ledger can move goods, read its own holds and look up an item by ID.

### Shared rows online

Before step 34, specify step 35's shared row interface in `trading.md`. Bind the kit's row
operations to the online feature across callers. After a crash, rebuild listings from open holds.
Require one sale among 1,000 buyers and one winner when a purchase races withdrawal.

For step 36, define permissions in `guilds.md` first. Reuse those operations on separate guild rows.
Check authority and update the roster in one transaction. Both players see the same members after
reopening. Declining grants no membership. A former leader loses the leader's powers.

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

A feature writes no SQL and no migration, so two agents never edit one list of migrations.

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
declare function payWithYes<Answer extends { readonly kind: string }>(
  feature: string,
  call: (yes: Consent | null) => Promise<Answer>, // FeatureClient adds 'unknown' to each answer
): Promise<Exclude<Answer, { readonly kind: 'needs-yes' }> | { readonly kind: 'cancelled' }>;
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

At each start and every hour, the kit releases each retired feature's holds, then removes its rows
and unread reports. Its faucet makes nothing. Never reuse a retired name because its keys and hold
IDs stay used.

The kit releases a deleted owner's holds every hour. The feature then sees `hold-ended`, and drops
its row. A feature that holds items also releases each hold whose terms
[a restore emptied](./ledger.md#constraints), and tells the owner to list it again.

## Tests

| Case                                                                             | What must hold                                             |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| The shop buys a drop, online and offline                                         | One item is burnt, 20 gold is paid, and the rows are equal |
| The reply to a sale is lost, the price in the code changes, and it is sent again | The first answer comes back, and nothing is paid twice     |
| A yes for another item, another price or another feature                         | `needs-yes`, and nothing moves                             |
| The day's gold runs out in the middle of two sales                               | The second is refused, and its item stays                  |
| The features service is killed before and after the ledger's answer              | One sale, once the screen sends it again                   |
| A player names an avatar of another account                                      | `no-such-avatar`, and the feature never ran                |
| A row in an old shape                                                            | It reads as the new one                                    |
| A feature loops for ever on one report                                           | Fights are paid, and an agent is told                      |
| The market is removed with an unsold listing                                     | The hold ends and the seller can use the item again        |

These must fail the type check: a feature that has another's ID, a call that its contract lacks, a
figure under another feature's name, `listGear` on `ledger`, and an `onReport` that waits.

## Build steps

1. **Serve calls.** Write the kit's types, rows, router and `submitWithYes`, on a planted feature.
   This comes with the folders and the walls, but for the ledger. Test the rows on SQLite in memory,
   until `libs/features-tables` comes with
   [the SQLite design's third step](./sqlite.md#build-steps).
2. **Add the shop,** with [reports](./reports.md#build-steps), when the online game first pays for a
   fight. Its screen may be plain. Test it with stand-ins for the open avatar and the yes, and give
   it no route in the live web app before [the switch](./switch.md). Test the calls with a
   [test signer](./accounts.md). Give the shop an example. Plant an endless loop in a copy of the
   shop.
3. **Play the shop offline,** with the same examples.
4. **Add shared rows for listings.** Release holds of retired features and deleted avatars with the
   first market listing.

## Designer's calls and assumptions

- **Rows are JSON in one table.** Turned down: tables for each feature, which put every new
  feature's migration into one numbered list, and need a check that no feature reads another's.
- **One call asks for the yes and pays.** Turned down: a call for the offer and one for the sale,
  which gives every feature an offer to store and to clear.
- **A row keeps the price that a player saw.** A price that changed between a sale and its retry
  would make the retry look like another sale.
- **`onReport` never pays.** It would have to wait for the ledger, and a report could then be half
  read. A player claims instead.
- **The two prices and the limit are placeholders,** for the owner to change once there is a game to
  balance.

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
