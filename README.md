# Flip 7 helper

A web app for the Flip 7 card game. Two modes: "📱 Phone draws" (the phone is the dealer with a virtual deck) or "🃏 Real deck" (tap which card came). It counts points, busts, Flip 7, Flip Three, Freeze and Second Chance, and on every turn advises whether to hit or stay (bust risk and the average score change based on the remaining deck).

Site: https://innademidova.github.io/flip7-helper/ - open it on the phone → "Add to Home Screen". Works offline; everything is stored only on the phone.

## Rules the app counts
- Deck of 94 cards: 12×"12", 11×"11" ... 1×"1", 1×"0"; +2, +4, +6, +8, +10, ×2; 3 each of Freeze, Flip Three and Second Chance.
- One card is dealt to each player in turn, then turns go around: hit or stay. A duplicate number busts, 0 for the round.
- 7 different numbers is a Flip 7: +15 and the round ends at once.
- Points: sum of numbers (×2 doubles only numbers) + bonuses.
- Freeze and Flip Three go to any active player (yourself too). If they come during a Flip Three, they wait until the three cards are done; on a bust they burn.
- Second Chance saves from one duplicate; a second one must go to an opponent without one.
- When the deck runs out the discard pile is shuffled. The game goes to 200 at the end of a round; the dealer moves around the table.

## Checks
- `node --test tests/*.test.mjs` - engine rules.
- `node tests/simulate.mjs 400` - simulator: hundreds of games with different strategies, checks that no cards get lost and scores add up; sample logs in `tests/sample-games.txt`.
