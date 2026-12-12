# Functional Design Document (FDD) — Game Rules & Mechanics

All 9 cartridges live in `src/components/games/`, are lazy-loaded via `next/dynamic(..., { ssr: false })` in `RoomShell.tsx`, and execute AI bot turns **only on the Host** (`isHost === true && activePlayer.isBot === true`).

## `CART-01`: Snakes & Ladders (`SnakesLadders.tsx`)
- **Board:** `10×10` boustrophedon (zig-zag) grid (`1` at bottom-left `row 9, col 0` → `10` at `row 9, col 9` → `11` at `row 8, col 9` → `100` at top-left `row 0, col 0`).
- **Movement:** Square-by-square hop animation (`110ms`/step + `playTokenHop` SFX) to `pos + dice`, then `250ms` pause before sliding/climbing any snake or ladder.
- **Exact-100 Rule:** If `pos + dice > 100`, token holds position (`NEED EXACT X TO FINISH`) and passes turn.
- **Bonus & Forfeit:** Rolling `6` grants a bonus roll; **three consecutive `6`s** forfeit the third roll and pass the turn.

## `CART-02`: Ludo (`LudoBlitz.tsx`)
- **Track:** 52-tile outer loop (`1..51` relative to each color's start), 5-tile colored Home Stretch (`52..56`), and Home (`57`).
- **Safe Squares:** 8 safe global indices (`0, 8, 13, 21, 26, 34, 39, 47`) where tokens cannot be captured.
- **Yard & Exact Home Entry:** Yard tokens (`0`) require `dice === 6` to exit to `1`. Any move where `step + dice > 57` is blocked.
- **Bonus Rolls:** Rolling `6`, capturing an opponent on a non-safe square, or landing a token on `57` (Home) grants a bonus roll. Three consecutive `6`s forfeit the turn.

## `CART-03`: UNO (`UnoBlitz.tsx`)
- **Deck:** 108-card deck (`0–9`, `Skip`, `Reverse`, `Draw Two`, `Wild`, `Wild Draw Four`), 7 cards dealt per player.
- **Playability:** Match active color, value/symbol, or play a Wild. In 2-player mode, `Reverse` acts as `Skip`.
- **UNO Call & Catch:** Players with 2 cards about to play down to 1 must press `[ UNO! ]`. Opponents can press `[ CATCH! ]` to penalize an uncalled 1-card hand with `+2` cards.

## `CART-04`: Dots & Boxes (`DotsBoxes.tsx`)
- **Grid:** `5×5` dots forming `4×4` (16) boxes.
- **Turn & Scoring:** Clicking an unclaimed edge claims it. Completing 1 or more boxes awards `+1 pt` per box and grants an immediate **bonus turn**. Highest score when all 16 boxes are claimed wins.

## `CART-05`: Connect 4 Sprint (`ConnectFourSprint.tsx`)
- **Grid:** `7` columns × `6` rows.
- **Human-Only Guarantee:** When `humanPlayers.length >= 2`, zero AI bots are spawned. A single AI bot is only added for solo (`1` human) play.
- **Win Condition:** First player to connect 4 discs horizontally, vertically, or diagonally wins.

## `CART-06`: Notebook Bingo (`NotebookBingo.tsx`)
- **Setup:** Each player has a private `5×5` grid containing `1–25` exactly once, via `[ SHUFFLE 1–25 ]` or `[ MANUAL FILL ]` (locked once the first number is called).
- **Gameplay:** Players take turns calling one uncalled number (`1–25`), marking it across all players' boards simultaneously.
- **Win Condition:** 12 winning lines (5 rows, 5 cols, 2 diagonals). Each completed line cuts the next letter in `B-I-N-G-O` left-to-right. First player to reach `>= 5` lines wins.

## `CART-07`: SOS Grid (`SosGame.tsx`)
- **Adaptive Grid:** `6×6` for `2–3` players; `8×8` for `4–5` players.
- **Detection:** Placing `S` checks all 8 directions for `S-O-S`; placing `O` checks all 4 opposing axes for `S-O-S`.
- **Scoring:** Each new `S-O-S` triplet awards `+1 pt` (deduplicated) and grants a **bonus turn**. Highest score when full wins.

## `CART-08`: Donkey / Gadidha (`DonkeyCards.tsx`)
- **Deck:** 52-card deck (`♠ ♥ ♦ ♣`, `2–A`, `A = 14`), dealt round-robin (`sum(hands) + trick + waste === 52`).
- **Opening Lead:** Holder of `♠A` leads Trick 1 and must play `♠A`.
- **Follow-Suit & Thulla:** Players holding `ledSuit` must follow suit. Playing an off-suit card triggers **THULLA (HIT!)**, ending the trick immediately and forcing the current highest `ledSuit` holder to pick up all trick cards. Last player with cards becomes the Donkey.

## `CART-09`: Mahabharata Chits (`MahabharataChits.tsx`)
- **Participants:** Supports `3–5` players; if `< 4` humans are seated, auto-fills AI bots up to 4 participants.
- **Warriors:** `KRISHNA`, `ARJUNA`, `KARNA`, `BHISHMA`, `ABHIMANYU` (sliced strictly to `activePlayers.length`).
- **Loop:** Each player holds `chitsPerSet` (`4`, `5`, or `6`) chits and passes 1 unwanted chit clockwise. Any player holding `chitsPerSet` identical chits triggers `[ SLAM CHITS! ]` to win the round.
