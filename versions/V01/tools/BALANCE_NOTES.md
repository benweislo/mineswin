# MINESWIN — Balance Notes v3 (3-type: diamond/empty/mine, 2026-03-10)

## Current Config (v3)

### Cell Types
- **💎 Diamond**: Increases multiplier. Must find diamonds to earn.
- **· Empty**: Neutral — no reward, no penalty. Reduces survival odds.
- **💣 Mine**: Game over. Penalty applied if diamonds were found.

### Tiers (Level 1)
| Tier | Grid | 💣 | 💎 | · | 1st Surv | Cost | Penalty | x1💎 | x2💎 | All💎 |
|------|------|----|----|---|----------|------|---------|------|------|-------|
| Bronze | 4×4 (16) | 2 | 3 | 11 | 88% | 10cr | 0% | x1.65 | x3.3 | x10 |
| Silver | 5×5 (25) | 4 | 4 | 17 | 84% | 25cr | 15% | x1.98 | x4.62 | x69 |
| Gold | 6×6 (36) | 7 | 5 | 24 | 81% | 50cr | 25% | x2.37 | x6.53 | x784 |
| Diamond | 7×7 (49) | 14 | 5 | 30 | 71% | 100cr | 35% | x3.76 | x16.92 | x11512 |

### Levels
| Level | Threshold | Cost Mult | Extra Mines | Penalty Add |
|-------|-----------|-----------|-------------|-------------|
| LVL 1 | 0cr | ×1 | +0 | +0% |
| LVL 2 | 750cr | ×2 | +1 | +10% |
| LVL 3 | 5000cr | ×4 | +2 | +20% |

## Multiplier Formula
Per diamond found: `mult *= (D_remaining + M) / D_remaining`
- D_remaining = total diamonds - diamonds already found
- M = total mines
- Final mult is floored with 1% house edge

## Simulation Results (300 sessions × 10 strategies × 4 tiers)

### Best strategies per tier (reaching Level 2):
- **Bronze**: one_diamond / target_1.5x → 80% L2, 20% bust (training ground)
- **Silver**: one_diamond / target_1.5x → 40-45% L2, 73-75% bust
- **Gold**: one_diamond / target_1.5x / target_2x → 30-32% L2, 19-23% bust ← SWEET SPOT
- **Diamond**: target_1.5x → 38% L2, 46% bust (high variance)

### Key insight: empty cells add "tension clicks"
Players must click through empties to find diamonds. Empties don't change the multiplier but DO reduce survival odds. This creates:
- More clicks per game (avg 2.3-5.2 vs old 1-3)
- More near-miss moments
- Strategic depth: cash out early with 1 diamond or push through empties for more

### Penalty impact (10000 "always clear" games):
- Bronze: 0cr penalty (by design), 90% hit mine
- Silver: avg 7cr penalty (total loss: 32cr), 99% hit mine
- Gold: avg 28cr penalty (total loss: 78cr), 100% hit mine
- Diamond: avg 38cr penalty (total loss: 138cr), 100% hit mine

### EV per game (Level 1, one_diamond strategy):
- Bronze: +2.5% (slightly generous — training)
- Silver: +1.4% (near-fair)
- Gold: -0.9% (slight house edge)
- Diamond: -2.1% (moderate house edge)

## Design Decisions

1. **3 cell types** — Empty cells create exploration; diamonds are the prize; mines are the threat
2. **Multiplier tied to diamonds, not clicks** — Empties are "free" (no reward) but risky (survival drops)
3. **Bronze 0% penalty** — Training ground, learn without extra punishment
4. **Variable grids (4×4 to 7×7)** — Each tier visually distinct, more empties = more tension
5. **Most cells are empty** — 69-71% of cells are empty across tiers
6. **one_diamond strategy is optimal** — Cash out after first diamond. Rewards cautious play.
7. **Diamond tier is high-variance** — x3.76 per diamond means big swings

## What works well:
- Bronze is genuinely safe (80% reach L2 with smart play)
- Gold is the skill player's sweet spot (30% L2, only 19% bust)
- Diamond is the gambler's tier (34% L2 but 48% bust with one_diamond)
- Empty cells create natural tension without affecting math
- Pushing for 2+ diamonds is extremely risky (6-30% win rate)
- Penalty scales proportionally — punishes greedy play

## vs v2 (safe/mine only):
- More clicks per game → more engagement
- Less "binary" feel (old: every click = reward or death)
- Empty cells provide breathing room and false safety
- Diamond hunts create "treasure seeking" psychology
